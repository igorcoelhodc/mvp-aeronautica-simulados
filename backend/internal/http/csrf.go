package httpapi

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"net/url"
	"strings"

	"aeronautica-simulados/backend/internal/observability"
)

// CSRFMiddleware aplica defesa em profundidade para rotas mutáveis (POST/PUT/PATCH/DELETE),
// exigindo X-Requested-With: XMLHttpRequest e validando Origin quando presente.
// Exceção explícita: POST /api/telemetry/events (usa navigator.sendBeacon sem headers customizados).
func CSRFMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet, http.MethodHead, http.MethodOptions:
			next.ServeHTTP(w, r)
			return
		}

		if r.URL.Path == "/api/telemetry/events" && r.Method == http.MethodPost {
			next.ServeHTTP(w, r)
			return
		}

		if !strings.EqualFold(strings.TrimSpace(r.Header.Get("X-Requested-With")), "XMLHttpRequest") {
			observability.LogSecurityEvent(r, "csrf_rejected", slog.String("reason", "missing_or_invalid_x_requested_with"))
			writeCSRFError(w, "Cabeçalho anti-CSRF ausente ou inválido.")
			return
		}

		if origin := strings.TrimSpace(r.Header.Get("Origin")); origin != "" {
			if !isSameOriginHost(origin, r) {
				observability.LogSecurityEvent(r, "csrf_rejected", slog.String("reason", "origin_mismatch"))
				writeCSRFError(w, "Origem da requisição não autorizada.")
				return
			}
		}

		next.ServeHTTP(w, r)
	})
}

func isSameOriginHost(origin string, r *http.Request) bool {
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" {
		return false
	}

	expectedHost := strings.TrimSpace(r.Header.Get("X-Forwarded-Host"))
	if expectedHost == "" {
		expectedHost = strings.TrimSpace(r.Host)
	}
	if expectedHost == "" {
		return false
	}

	// Caso X-Forwarded-Host tenha múltiplos valores separados por vírgula, usa o primeiro
	if idx := strings.Index(expectedHost, ","); idx >= 0 {
		expectedHost = strings.TrimSpace(expectedHost[:idx])
	}

	return strings.EqualFold(u.Host, expectedHost)
}

func writeCSRFError(w http.ResponseWriter, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusForbidden)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}
