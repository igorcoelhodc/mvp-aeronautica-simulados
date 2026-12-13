package ratelimit

import (
	"context"
	"encoding/json"
	"log/slog"
	"math"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"aeronautica-simulados/backend/internal/observability"
)

type bucket struct {
	tokens     float64
	lastRefill time.Time
	lastSeen   time.Time
}

// Limiter implementa um Token Bucket em memória com limpeza periódica para evitar vazamento de memória.
type Limiter struct {
	mu          sync.Mutex
	buckets     map[string]*bucket
	ratePerSec  float64
	burst       float64
	idleTimeout time.Duration
}

// NewLimiter cria um limitador com taxa por minuto, capacidade de burst e limpeza automática vinculada ao ctx.
func NewLimiter(ctx context.Context, ratePerMinute int, burst int) *Limiter {
	if ratePerMinute <= 0 {
		ratePerMinute = 60
	}
	return NewLimiterWithRate(ctx, float64(ratePerMinute)/60.0, burst)
}

// NewLimiterWithRate cria um limitador com taxa arbitrária por segundo (ex.: 10/3600 para 10 req/hora).
func NewLimiterWithRate(ctx context.Context, ratePerSec float64, burst int) *Limiter {
	if ratePerSec <= 0 {
		ratePerSec = 1.0 / 60.0
	}
	if burst <= 0 {
		burst = 1
	}

	l := &Limiter{
		buckets:     make(map[string]*bucket),
		ratePerSec:  ratePerSec,
		burst:       float64(burst),
		idleTimeout: 15 * time.Minute,
	}

	if ctx != nil {
		go l.cleanupLoop(ctx, 2*time.Minute)
	}

	return l
}

func (l *Limiter) cleanupLoop(ctx context.Context, interval time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case now := <-ticker.C:
			l.prune(now)
		}
	}
}

func (l *Limiter) prune(now time.Time) {
	l.mu.Lock()
	defer l.mu.Unlock()

	for key, b := range l.buckets {
		if now.Sub(b.lastSeen) > l.idleTimeout {
			delete(l.buckets, key)
		}
	}
}

// Allow verifica se a chave pode consumir 1 token e retorna (permitido, retryAfterSegundos).
func (l *Limiter) Allow(key string) (bool, int) {
	return l.allowAt(key, time.Now())
}

func (l *Limiter) allowAt(key string, now time.Time) (bool, int) {
	if key == "" {
		key = "unknown"
	}

	l.mu.Lock()
	defer l.mu.Unlock()

	b, exists := l.buckets[key]
	if !exists {
		l.buckets[key] = &bucket{
			tokens:     l.burst - 1,
			lastRefill: now,
			lastSeen:   now,
		}
		return true, 0
	}

	elapsed := now.Sub(b.lastRefill).Seconds()
	if elapsed > 0 {
		b.tokens = math.Min(l.burst, b.tokens+elapsed*l.ratePerSec)
		b.lastRefill = now
	}
	b.lastSeen = now

	if b.tokens >= 1.0 {
		b.tokens -= 1.0
		return true, 0
	}

	needed := 1.0 - b.tokens
	waitSec := int(math.Ceil(needed / l.ratePerSec))
	if waitSec < 1 {
		waitSec = 1
	}
	return false, waitSec
}

// ResolveClientIP resolve o IP real do cliente de forma segura contra spoofing.
// Usa CF-Connecting-IP somente quando trustCloudflareHeaders=true; caso contrário,
// usa o último IP (mais à direita) de X-Forwarded-For (adicionado pelo Caddy) ou RemoteAddr.
func ResolveClientIP(r *http.Request, trustCloudflareHeaders bool) string {
	if trustCloudflareHeaders {
		if cfIP := strings.TrimSpace(r.Header.Get("CF-Connecting-IP")); cfIP != "" {
			if parsed := net.ParseIP(cfIP); parsed != nil {
				return parsed.String()
			}
			return cfIP
		}
	}

	if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
		parts := strings.Split(xff, ",")
		for i := len(parts) - 1; i >= 0; i-- {
			candidate := strings.TrimSpace(parts[i])
			if candidate == "" {
				continue
			}
			if parsed := net.ParseIP(candidate); parsed != nil {
				return parsed.String()
			}
			return candidate
		}
	}

	remote := strings.TrimSpace(r.RemoteAddr)
	if host, _, err := net.SplitHostPort(remote); err == nil && host != "" {
		return host
	}
	return remote
}

// Middleware aplica o rate limit com chave derivada da requisição e responde 429 com Retry-After.
func Middleware(limiter *Limiter, keyFn func(*http.Request) string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			key := keyFn(r)
			if allowed, retryAfter := limiter.Allow(key); !allowed {
				observability.LogSecurityEvent(r, "rate_limit_exceeded",
					slog.String("limit_key", key),
					slog.Int("retry_after_sec", retryAfter),
				)
				WriteTooManyRequests(w, retryAfter)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func WriteTooManyRequests(w http.ResponseWriter, retryAfter int) {
	if retryAfter < 1 {
		retryAfter = 1
	}
	w.Header().Set("Retry-After", strconv.Itoa(retryAfter))
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusTooManyRequests)
	_ = json.NewEncoder(w).Encode(map[string]string{
		"error": "Muitas requisições em sequência. Aguarde alguns instantes e tente novamente.",
	})
}
