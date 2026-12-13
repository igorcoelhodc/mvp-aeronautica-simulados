package ratelimit

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"aeronautica-simulados/backend/internal/observability"
)

func TestResolveClientIP(t *testing.T) {
	t.Run("usa ultimo IP de X-Forwarded-For quando TRUST_CLOUDFLARE_HEADERS=false", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
		req.Header.Set("CF-Connecting-IP", "1.1.1.1")
		req.Header.Set("X-Forwarded-For", "9.9.9.9, 198.51.100.42")
		req.RemoteAddr = "172.18.0.5:54321"

		got := ResolveClientIP(req, false)
		if got != "198.51.100.42" {
			t.Fatalf("esperava 198.51.100.42 (último IP do XFF), obteve %q", got)
		}
	})

	t.Run("usa CF-Connecting-IP apenas quando TRUST_CLOUDFLARE_HEADERS=true", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
		req.Header.Set("CF-Connecting-IP", "203.0.113.10")
		req.Header.Set("X-Forwarded-For", "198.51.100.42")
		req.RemoteAddr = "172.18.0.5:54321"

		got := ResolveClientIP(req, true)
		if got != "203.0.113.10" {
			t.Fatalf("esperava 203.0.113.10, obteve %q", got)
		}
	})

	t.Run("fallback para RemoteAddr sem porta", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
		req.RemoteAddr = "192.0.2.55:4444"

		got := ResolveClientIP(req, false)
		if got != "192.0.2.55" {
			t.Fatalf("esperava 192.0.2.55, obteve %q", got)
		}
	})
}

func TestLimiter_BurstAndRetryAfter(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	lim := NewLimiter(ctx, 60, 2) // 1 req/s, burst 2
	now := time.Now()

	if ok, _ := lim.allowAt("10.0.0.1", now); !ok {
		t.Fatal("primeira requisição deveria ser permitida")
	}
	if ok, _ := lim.allowAt("10.0.0.1", now); !ok {
		t.Fatal("segunda requisição (burst) deveria ser permitida")
	}
	ok, retry := lim.allowAt("10.0.0.1", now)
	if ok || retry < 1 {
		t.Fatalf("terceira requisição deveria bloquear com retry>=1, obteve ok=%v retry=%d", ok, retry)
	}

	// Após 1 segundo deve liberar 1 token
	if ok, _ := lim.allowAt("10.0.0.1", now.Add(1100*time.Millisecond)); !ok {
		t.Fatal("requisição após recarga deveria ser permitida")
	}
}

func TestMiddleware_EmitsRateLimitExceededEvent(t *testing.T) {
	var buf bytes.Buffer
	prev := slog.Default()
	slog.SetDefault(observability.NewJSONLogger(&buf, "INFO"))
	defer slog.SetDefault(prev)

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	lim := NewLimiter(ctx, 60, 1)
	mw := Middleware(lim, func(r *http.Request) string { return "203.0.113.88" })
	handler := mw(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	// 1a requisição passa
	req1 := httptest.NewRequest(http.MethodPost, "/api/auth/register", nil)
	rec1 := httptest.NewRecorder()
	handler.ServeHTTP(rec1, req1)
	if rec1.Code != http.StatusOK {
		t.Fatalf("1a req status = %d, want 200", rec1.Code)
	}

	// 2a requisição estoura burst e deve emitir rate_limit_exceeded
	req2 := httptest.NewRequest(http.MethodPost, "/api/auth/register", nil)
	req2 = req2.WithContext(observability.WithClientIP(req2.Context(), "203.0.113.88"))
	rec2 := httptest.NewRecorder()
	handler.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusTooManyRequests {
		t.Fatalf("2a req status = %d, want 429", rec2.Code)
	}

	var entry map[string]any
	if err := json.Unmarshal(buf.Bytes(), &entry); err != nil {
		t.Fatalf("JSON inválido no log de rate limit: %v (%s)", err, buf.String())
	}
	if entry["log_type"] != "security_event" || entry["event"] != "rate_limit_exceeded" {
		t.Fatalf("evento inesperado: %+v", entry)
	}
	if entry["client_ip"] != "203.0.113.88" {
		t.Fatalf("client_ip = %v, want 203.0.113.88", entry["client_ip"])
	}
}
