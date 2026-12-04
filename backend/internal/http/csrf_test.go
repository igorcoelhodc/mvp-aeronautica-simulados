package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCSRFMiddleware(t *testing.T) {
	okHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	handler := CSRFMiddleware(okHandler)

	t.Run("permite GET sem cabeçalho", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/auth/me", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("esperava 200, obteve %d", rec.Code)
		}
	})

	t.Run("permite POST /api/telemetry/events sem X-Requested-With (sendBeacon)", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/telemetry/events", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("esperava 200, obteve %d", rec.Code)
		}
	})

	t.Run("bloqueia POST sem X-Requested-With", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/simulados", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("esperava 403, obteve %d", rec.Code)
		}
	})

	t.Run("bloqueia POST com Origin divergente", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/simulados", nil)
		req.Host = "aasimulados.app"
		req.Header.Set("X-Requested-With", "XMLHttpRequest")
		req.Header.Set("Origin", "https://evil.example.com")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("esperava 403, obteve %d", rec.Code)
		}
	})

	t.Run("permite POST com X-Requested-With e Origin compatível", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/simulados", nil)
		req.Host = "aasimulados.app"
		req.Header.Set("X-Requested-With", "XMLHttpRequest")
		req.Header.Set("Origin", "https://aasimulados.app")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("esperava 200, obteve %d", rec.Code)
		}
	})
}
