package observability

import (
	"sync"
	"sync/atomic"
	"time"
)

const MaxRecentSecurityEvents = 50

// SecurityEventRecord representa um evento de segurança armazenado no ring buffer em memória.
type SecurityEventRecord struct {
	Timestamp string `json:"timestamp"`
	Event     string `json:"event"`
	ClientIP  string `json:"client_ip"`
	Method    string `json:"method"`
	Path      string `json:"path"`
	Reason    string `json:"reason,omitempty"`
}

// RuntimeMetricsSnapshot representa o retrato instantâneo de saúde e segurança em memória.
type RuntimeMetricsSnapshot struct {
	UptimeSeconds    int64                 `json:"uptime_seconds"`
	HTTP5xxTotal     int64                 `json:"http_5xx_total"`
	HTTP4xxAuthTotal int64                 `json:"http_4xx_auth_total"`
	SecurityCounts   map[string]int64      `json:"security_counts"`
	RecentEvents     []SecurityEventRecord `json:"recent_events"`
}

type runtimeMetricsStore struct {
	startedAt        time.Time
	http5xxTotal     atomic.Int64
	http4xxAuthTotal atomic.Int64

	mu             sync.RWMutex
	securityCounts map[string]int64
	ring           [MaxRecentSecurityEvents]SecurityEventRecord
	head           int // próximo índice de escrita
	count          int // total de itens atualmente preenchidos (<= MaxRecentSecurityEvents)
}

var knownSecurityEventKeys = []string{
	"auth_login_failed",
	"rate_limit_exceeded",
	"csrf_rejected",
	"rbac_denied",
	"upload_rejected",
}

func newRuntimeMetricsStore() *runtimeMetricsStore {
	counts := make(map[string]int64, len(knownSecurityEventKeys))
	for _, k := range knownSecurityEventKeys {
		counts[k] = 0
	}
	return &runtimeMetricsStore{
		startedAt:      time.Now().UTC(),
		securityCounts: counts,
	}
}

var defaultMetricsStore = newRuntimeMetricsStore()

// RecordHTTPStatus contabiliza respostas 5xx e 401/403/429 em memória.
func RecordHTTPStatus(status int) {
	if status >= 500 {
		defaultMetricsStore.http5xxTotal.Add(1)
		return
	}
	if status == 401 || status == 403 || status == 429 {
		defaultMetricsStore.http4xxAuthTotal.Add(1)
	}
}

// RecordSecurityEvent incrementa o contador do evento e grava no ring buffer fixo de 50 posições.
func RecordSecurityEvent(rec SecurityEventRecord) {
	if rec.Timestamp == "" {
		rec.Timestamp = time.Now().UTC().Format(time.RFC3339)
	}
	if rec.Event == "" {
		rec.Event = "unknown"
	}

	s := defaultMetricsStore
	s.mu.Lock()
	defer s.mu.Unlock()

	s.securityCounts[rec.Event]++
	s.ring[s.head] = rec
	s.head = (s.head + 1) % MaxRecentSecurityEvents
	if s.count < MaxRecentSecurityEvents {
		s.count++
	}
}

// GetRuntimeMetrics retorna snapshot thread-safe com os eventos ordenados do mais recente ao mais antigo.
func GetRuntimeMetrics() RuntimeMetricsSnapshot {
	s := defaultMetricsStore

	s.mu.RLock()
	defer s.mu.RUnlock()

	countsCopy := make(map[string]int64, len(s.securityCounts))
	for k, v := range s.securityCounts {
		countsCopy[k] = v
	}

	recent := make([]SecurityEventRecord, 0, s.count)
	for i := 0; i < s.count; i++ {
		idx := (s.head - 1 - i + MaxRecentSecurityEvents) % MaxRecentSecurityEvents
		recent = append(recent, s.ring[idx])
	}

	uptime := int64(time.Since(s.startedAt).Seconds())
	if uptime < 0 {
		uptime = 0
	}

	return RuntimeMetricsSnapshot{
		UptimeSeconds:    uptime,
		HTTP5xxTotal:     s.http5xxTotal.Load(),
		HTTP4xxAuthTotal: s.http4xxAuthTotal.Load(),
		SecurityCounts:   countsCopy,
		RecentEvents:     recent,
	}
}

// ResetRuntimeMetricsForTest reinicia os contadores e o ring buffer (uso exclusivo em testes).
func ResetRuntimeMetricsForTest() {
	defaultMetricsStore = newRuntimeMetricsStore()
}
