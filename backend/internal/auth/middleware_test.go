package auth

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestRBACMiddlewares(t *testing.T) {
	okHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})

	cases := []struct {
		name           string
		perfil         string
		useAdmin       bool
		expectedStatus int
	}{
		{"ALUNO bloqueado em RequireCurador", "ALUNO", false, http.StatusForbidden},
		{"INSTRUTOR permitido em RequireCurador", "INSTRUTOR", false, http.StatusOK},
		{"ADMIN permitido em RequireCurador", "ADMIN", false, http.StatusOK},
		{"ALUNO bloqueado em RequireAdmin", "ALUNO", true, http.StatusForbidden},
		{"INSTRUTOR bloqueado em RequireAdmin", "INSTRUTOR", true, http.StatusForbidden},
		{"ADMIN permitido em RequireAdmin", "ADMIN", true, http.StatusOK},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/api/admin/questoes", nil)
			claims := &Claims{Perfil: tc.perfil}
			claims.Subject = "11111111-1111-4111-8111-111111111111"
			req = req.WithContext(context.WithValue(req.Context(), claimsContextKey, claims))

			rec := httptest.NewRecorder()
			if tc.useAdmin {
				RequireAdmin(okHandler).ServeHTTP(rec, req)
			} else {
				RequireCurador(okHandler).ServeHTTP(rec, req)
			}

			if rec.Code != tc.expectedStatus {
				t.Fatalf("esperava status %d, obteve %d", tc.expectedStatus, rec.Code)
			}
		})
	}
}
