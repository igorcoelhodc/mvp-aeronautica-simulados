package auth

import (
	"context"
	"encoding/json"
	"fmt"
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

func TestValidateOnboardingInputAndParse(t *testing.T) {
	t.Run("aceita novidade_vista e tours_vistos validos com deduplicacao", func(t *testing.T) {
		nv := "2026-12-v2"
		tours := []string{"estudos_v1", "dashboard_v1", "estudos_v1"}
		gotNV, gotTours, ok, err := ValidateOnboardingInput(&OnboardingStateInput{
			NovidadeVista: &nv,
			ToursVistos:   &tours,
		})
		if err != nil || !ok {
			t.Fatalf("esperava sucesso, obteve ok=%v err=%v", ok, err)
		}
		if gotNV == nil || *gotNV != "2026-12-v2" {
			t.Fatalf("novidade_vista inesperada: %v", gotNV)
		}
		if len(gotTours) != 2 || gotTours[0] != "estudos_v1" || gotTours[1] != "dashboard_v1" {
			t.Fatalf("tours_vistos inesperados: %+v", gotTours)
		}
	})

	t.Run("rejeita novidade_vista acima de 32 caracteres ou invalida", func(t *testing.T) {
		tooLong := strings.Repeat("a", 33)
		if _, _, _, err := ValidateOnboardingInput(&OnboardingStateInput{NovidadeVista: &tooLong}); err == nil {
			t.Fatalf("esperava erro para novidade_vista > 32 chars")
		}
		badChars := "2026<script>"
		if _, _, _, err := ValidateOnboardingInput(&OnboardingStateInput{NovidadeVista: &badChars}); err == nil {
			t.Fatalf("esperava erro para caracteres invalidos em novidade_vista")
		}
	})

	t.Run("rejeita mais de 20 itens ou slugs invalidos em tours_vistos", func(t *testing.T) {
		many := make([]string, 21)
		for i := range many {
			many[i] = fmt.Sprintf("tour_%d", i)
		}
		if _, _, _, err := ValidateOnboardingInput(&OnboardingStateInput{ToursVistos: &many}); err == nil {
			t.Fatalf("esperava erro para > 20 tours_vistos")
		}

		badSlug := []string{"estudos-v1"} // hífen fora de alfanumérico/underscore
		if _, _, _, err := ValidateOnboardingInput(&OnboardingStateInput{ToursVistos: &badSlug}); err == nil {
			t.Fatalf("esperava erro para slug com hifen em tours_vistos")
		}
	})

	t.Run("parseOnboardingState normaliza objeto vazio sem slice nil", func(t *testing.T) {
		st := parseOnboardingState("{}")
		if st.NovidadeVista != "" || st.ToursVistos == nil || len(st.ToursVistos) != 0 {
			t.Fatalf("estado padrao inesperado: %+v", st)
		}
	})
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
		claims := &Claims{Perfil: "ALUNO"}
		claims.Subject = "00000000-0000-0000-0000-000000000001"
		ctx := context.WithValue(req.Context(), claimsContextKey, claims)
		return req.WithContext(ctx)
	}

	t.Run("json malformado retorna 400", func(t *testing.T) {
		rec := httptest.NewRecorder()
		h.UpdatePreferencias(rec, authReq(`{"tema_preferido":`))

		if rec.Code != http.StatusBadRequest {
			t.Fatalf("status esperado 400, obtido %d", rec.Code)
		}
	})

	t.Run("body vazio ou objeto vazio retorna 400", func(t *testing.T) {
		for _, raw := range []string{``, `{}`} {
			rec := httptest.NewRecorder()
			h.UpdatePreferencias(rec, authReq(raw))

			if rec.Code != http.StatusBadRequest {
				t.Fatalf("para %q status esperado 400, obtido %d", raw, rec.Code)
			}
		}
	})

	t.Run("slug de tema fora da allowlist retorna 400", func(t *testing.T) {
		for _, slug := range []string{"", "dark", "RADAR", "outro"} {
			payload, _ := json.Marshal(map[string]string{"tema_preferido": slug})
			rec := httptest.NewRecorder()
			h.UpdatePreferencias(rec, authReq(string(payload)))

			if rec.Code != http.StatusBadRequest {
				t.Fatalf("para %q esperava 400, obtido %d", slug, rec.Code)
			}
		}
	})

	t.Run("onboarding_estado com chaves desconhecidas ou valores invalidos retorna 400", func(t *testing.T) {
		invalidPayloads := []string{
			`{"onboarding_estado":{}}`,
			`{"onboarding_estado":{"chave_extra":true}}`,
			`{"onboarding_estado":{"novidade_vista":"123456789012345678901234567890123"}}`,
			`{"onboarding_estado":{"tours_vistos":["slug-invalido!"]}}`,
			`{"campo_desconhecido":"x"}`,
		}
		for _, raw := range invalidPayloads {
			rec := httptest.NewRecorder()
			h.UpdatePreferencias(rec, authReq(raw))

			if rec.Code != http.StatusBadRequest {
				t.Fatalf("para payload %s esperava 400, obtido %d", raw, rec.Code)
			}
		}
	})
}
