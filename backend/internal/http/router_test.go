package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHealthHandler(t *testing.T) {
	t.Run("retorna 200 ok quando banco responde", func(t *testing.T) {
		h := healthHandler(func(ctx context.Context) error {
			return nil
		})

		req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("esperava status 200, obteve %d", rec.Code)
		}

		var body map[string]string
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("erro ao decodificar JSON: %v", err)
		}
		if body["status"] != "ok" || body["db"] != "ok" {
			t.Fatalf("payload inesperado: %+v", body)
		}
	})

	t.Run("retorna 503 degraded sem vazar erro interno do PostgreSQL", func(t *testing.T) {
		secretErr := errors.New("FATAL: password authentication failed for user aeronautica at 10.0.0.5")
		h := healthHandler(func(ctx context.Context) error {
			return secretErr
		})

		req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)

		if rec.Code != http.StatusServiceUnavailable {
			t.Fatalf("esperava status 503, obteve %d", rec.Code)
		}

		raw := rec.Body.String()
		if strings.Contains(raw, "password") || strings.Contains(raw, "10.0.0.5") || strings.Contains(raw, "FATAL") {
			t.Fatalf("resposta vazou detalhes internos do erro: %s", raw)
		}

		var body map[string]string
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("erro ao decodificar JSON: %v", err)
		}
		if body["status"] != "degraded" || body["db"] != "unreachable" {
			t.Fatalf("payload inesperado: %+v", body)
		}
	})
}
