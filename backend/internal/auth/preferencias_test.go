package auth

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestIsValidTheme(t *testing.T) {
	valid := []string{"padrao", "radar", "noturna", "fumaca", "patrouille"}
	for _, slug := range valid {
		if !IsValidTheme(slug) {
			t.Errorf("esperava tema válido para %q", slug)
		}
	}

	invalid := []string{"", "PADRAO", "radar ", "dark", "neon", "padrao; DROP TABLE usuarios;", "admin"}
	for _, slug := range invalid {
		if IsValidTheme(slug) {
			t.Errorf("esperava tema inválido para %q", slug)
		}
	}
}

func TestUpdatePreferenciasValidacao(t *testing.T) {
	h := NewHandler(nil, nil, false, false, nil)

	t.Run("sem autenticacao retorna 401", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPatch, "/api/me/preferencias", strings.NewReader(`{"tema_preferido":"radar"}`))
		rec := httptest.NewRecorder()

		h.UpdatePreferencias(rec, req)

		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("status esperado 401, obtido %d", rec.Code)
		}
	})

	authReq := func(body string) *http.Request {
		req := httptest.NewRequest(http.MethodPatch, "/api/me/preferencias", strings.NewReader(body))
		ctx := context.WithValue(req.Context(), claimsContextKey, &Claims{
			Subject: "00000000-0000-0000-0000-000000000001",
			Perfil:  "ALUNO",
		})
		return req.WithContext(ctx)
	}

	t.Run("json malformado retorna 400", func(t *testing.T) {
		rec := httptest.NewRecorder()
		h.UpdatePreferencias(rec, authReq(`{"tema_preferido":`))

		if rec.Code != http.StatusBadRequest {
			t.Fatalf("status esperado 400, obtido %d", rec.Code)
		}
	})

	t.Run("body vazio retorna 400", func(t *testing.T) {
		rec := httptest.NewRecorder()
		h.UpdatePreferencias(rec, authReq(``))

		if rec.Code != http.StatusBadRequest {
			t.Fatalf("status esperado 400, obtido %d", rec.Code)
		}
	})

	t.Run("slug fora da allowlist retorna 400", func(t *testing.T) {
		for _, slug := range []string{"", "dark", "RADAR", "outro"} {
			payload, _ := json.Marshal(map[string]string{"tema_preferido": slug})
			rec := httptest.NewRecorder()
			h.UpdatePreferencias(rec, authReq(string(payload)))

			if rec.Code != http.StatusBadRequest {
				t.Fatalf("para %q esperava 400, obtido %d", slug, rec.Code)
			}
		}
	})
}
