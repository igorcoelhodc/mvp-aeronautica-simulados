package observability

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5/middleware"
)

func TestMaskEmail(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"Igor.Silva@dominio.com", "ig***@dominio.com"},
		{"ab@teste.com.br", "a***@teste.com.br"},
		{"a@teste.com", "a***@teste.com"},
		{"", "***"},
		{"sem-arroba", "***"},
	}
	for _, tc := range cases {
		if got := MaskEmail(tc.in); got != tc.want {
			t.Errorf("MaskEmail(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestHTTPMiddleware_PropagatesUserIDAndExcludesSensitiveHeaders(t *testing.T) {
	var buf bytes.Buffer
	prev := slog.Default()
	slog.SetDefault(NewJSONLogger(&buf, "INFO"))
	defer slog.SetDefault(prev)

	handler := middleware.RequestID(
		HTTPMiddleware(func(_ *http.Request) string { return "203.0.113.42" })(
			http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				SetRequestUserID(r.Context(), "user-uuid-123")
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write([]byte(`{"ok":true}`))
			}),
		),
	)

	req := httptest.NewRequest(http.MethodPost, "/api/simulados", strings.NewReader(`{"senha":"segredo-bruto"}`))
	req.Header.Set("User-Agent", "AeroTest/1.0")
	req.Header.Set("Cookie", "aero_token=super-secret-jwt-value")
	req.Header.Set("Authorization", "Bearer super-secret-bearer")
	req.Header.Set("X-CSRF-Token", "secret-csrf-value")

	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	rawLog := buf.String()
	for _, forbidden := range []string{
		"super-secret-jwt-value",
		"super-secret-bearer",
		"secret-csrf-value",
		"segredo-bruto",
	} {
		if strings.Contains(rawLog, forbidden) {
			t.Fatalf("log expôs dado sensível %q: %s", forbidden, rawLog)
		}
	}

	var entry map[string]any
	if err := json.Unmarshal(buf.Bytes(), &entry); err != nil {
		t.Fatalf("saída do slog não é JSON válido: %v (%s)", err, rawLog)
	}

	if entry["log_type"] != "http_access" {
		t.Errorf("log_type = %v, want http_access", entry["log_type"])
	}
	if entry["user_id"] != "user-uuid-123" {
		t.Errorf("user_id = %v, want user-uuid-123", entry["user_id"])
	}
	if entry["client_ip"] != "203.0.113.42" {
		t.Errorf("client_ip = %v, want 203.0.113.42", entry["client_ip"])
	}
	if entry["level"] != "INFO" {
		t.Errorf("level = %v, want INFO", entry["level"])
	}
	if entry["request_id"] == "" {
		t.Errorf("request_id não deveria ser vazio")
	}
}

func TestHTTPMiddleware_DynamicLevels(t *testing.T) {
	cases := []struct {
		status    int
		wantLevel string
	}{
		{http.StatusOK, "INFO"},
		{http.StatusNotFound, "INFO"},
		{http.StatusUnauthorized, "WARN"},
		{http.StatusForbidden, "WARN"},
		{http.StatusTooManyRequests, "WARN"},
		{http.StatusInternalServerError, "ERROR"},
	}

	for _, tc := range cases {
		var buf bytes.Buffer
		prev := slog.Default()
		slog.SetDefault(NewJSONLogger(&buf, "INFO"))

		h := HTTPMiddleware(nil)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(tc.status)
		}))
		req := httptest.NewRequest(http.MethodGet, "/api/teste", nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		slog.SetDefault(prev)

		var entry map[string]any
		if err := json.Unmarshal(buf.Bytes(), &entry); err != nil {
			t.Fatalf("status %d: JSON inválido: %v", tc.status, err)
		}
		if entry["level"] != tc.wantLevel {
			t.Errorf("status %d: level = %v, want %s", tc.status, entry["level"], tc.wantLevel)
		}
	}
}

func TestLogSecurityEvent(t *testing.T) {
	var buf bytes.Buffer
	prev := slog.Default()
	slog.SetDefault(NewJSONLogger(&buf, "INFO"))
	defer slog.SetDefault(prev)

	req := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
	ctx := WithClientIP(req.Context(), "198.51.100.7")
	ctx = WithRequestMeta(ctx, &RequestMeta{UserID: "usr-99"})
	req = req.WithContext(ctx)

	LogSecurityEvent(req, "auth_login_failed",
		slog.String("email_masked", MaskEmail("piloto@aeronautica.com")),
		slog.String("reason", "invalid_credentials"),
	)

	var entry map[string]any
	if err := json.Unmarshal(buf.Bytes(), &entry); err != nil {
		t.Fatalf("JSON inválido: %v", err)
	}
	if entry["log_type"] != "security_event" {
		t.Errorf("log_type = %v, want security_event", entry["log_type"])
	}
	if entry["event"] != "auth_login_failed" {
		t.Errorf("event = %v, want auth_login_failed", entry["event"])
	}
	if entry["client_ip"] != "198.51.100.7" {
		t.Errorf("client_ip = %v, want 198.51.100.7", entry["client_ip"])
	}
	if entry["email_masked"] != "pi***@aeronautica.com" {
		t.Errorf("email_masked = %v, want pi***@aeronautica.com", entry["email_masked"])
	}
	if entry["user_id"] != "usr-99" {
		t.Errorf("user_id = %v, want usr-99", entry["user_id"])
	}
}
