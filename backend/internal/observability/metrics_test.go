package observability

import (
	"fmt"
	"net/http"
	"sync"
	"testing"
)

func TestRuntimeMetrics_RingBufferAndCounters(t *testing.T) {
	ResetRuntimeMetricsForTest()

	RecordHTTPStatus(http.StatusOK)
	RecordHTTPStatus(http.StatusNotFound)
	RecordHTTPStatus(http.StatusUnauthorized)
	RecordHTTPStatus(http.StatusForbidden)
	RecordHTTPStatus(http.StatusTooManyRequests)
	RecordHTTPStatus(http.StatusInternalServerError)
	RecordHTTPStatus(http.StatusBadGateway)

	for i := 1; i <= 65; i++ {
		RecordSecurityEvent(SecurityEventRecord{
			Event:    "auth_login_failed",
			ClientIP: "198.51.100.1",
			Method:   http.MethodPost,
			Path:     "/api/auth/login",
			Reason:   fmt.Sprintf("attempt_%02d", i),
		})
	}
	RecordSecurityEvent(SecurityEventRecord{
		Event:    "csrf_rejected",
		ClientIP: "198.51.100.2",
		Method:   http.MethodPost,
		Path:     "/api/simulados",
		Reason:   "missing_or_invalid_x_requested_with",
	})

	snap := GetRuntimeMetrics()

	if snap.HTTP5xxTotal != 2 {
		t.Fatalf("HTTP5xxTotal = %d, want 2", snap.HTTP5xxTotal)
	}
	if snap.HTTP4xxAuthTotal != 3 {
		t.Fatalf("HTTP4xxAuthTotal = %d, want 3", snap.HTTP4xxAuthTotal)
	}
	if snap.SecurityCounts["auth_login_failed"] != 65 {
		t.Fatalf("auth_login_failed = %d, want 65", snap.SecurityCounts["auth_login_failed"])
	}
	if snap.SecurityCounts["csrf_rejected"] != 1 {
		t.Fatalf("csrf_rejected = %d, want 1", snap.SecurityCounts["csrf_rejected"])
	}
	if len(snap.RecentEvents) != MaxRecentSecurityEvents {
		t.Fatalf("len(RecentEvents) = %d, want %d", len(snap.RecentEvents), MaxRecentSecurityEvents)
	}
	// Mais recente primeiro: csrf_rejected, seguido por attempt_65 .. attempt_17
	if snap.RecentEvents[0].Event != "csrf_rejected" {
		t.Fatalf("RecentEvents[0].Event = %q, want csrf_rejected", snap.RecentEvents[0].Event)
	}
	if snap.RecentEvents[1].Reason != "attempt_65" {
		t.Fatalf("RecentEvents[1].Reason = %q, want attempt_65", snap.RecentEvents[1].Reason)
	}
	if snap.RecentEvents[49].Reason != "attempt_17" {
		t.Fatalf("RecentEvents[49].Reason = %q, want attempt_17", snap.RecentEvents[49].Reason)
	}
}

func TestRuntimeMetrics_ConcurrentAccess(t *testing.T) {
	ResetRuntimeMetricsForTest()

	var wg sync.WaitGroup
	for g := 0; g < 16; g++ {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			for i := 0; i < 40; i++ {
				RecordHTTPStatus(500)
				RecordHTTPStatus(429)
				RecordSecurityEvent(SecurityEventRecord{
					Event:    "rate_limit_exceeded",
					ClientIP: "203.0.113.10",
					Method:   http.MethodPost,
					Path:     "/api/auth/login",
					Reason:   fmt.Sprintf("g%d_%d", id, i),
				})
				_ = GetRuntimeMetrics()
			}
		}(g)
	}
	wg.Wait()

	snap := GetRuntimeMetrics()
	if snap.HTTP5xxTotal != 16*40 {
		t.Fatalf("HTTP5xxTotal = %d, want %d", snap.HTTP5xxTotal, 16*40)
	}
	if snap.SecurityCounts["rate_limit_exceeded"] != 16*40 {
		t.Fatalf("rate_limit_exceeded = %d, want %d", snap.SecurityCounts["rate_limit_exceeded"], 16*40)
	}
	if len(snap.RecentEvents) != MaxRecentSecurityEvents {
		t.Fatalf("len(RecentEvents) = %d, want %d", len(snap.RecentEvents), MaxRecentSecurityEvents)
	}
}
