package curadoria

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestValidateCursoRequest(t *testing.T) {
	t.Run("normaliza e aceita curso valido", func(t *testing.T) {
		out, errMsg := validateCursoRequest(cursoRequest{
			Tipo:       "ground_school",
			Codigo:     " c172s ",
			Nome:       " Cessna 172S Skyhawk ",
			Fabricante: " Cessna ",
			Descricao:  " Sistemas, limitações e performance ",
			Ordem:      2,
		})
		if errMsg != "" {
			t.Fatalf("esperava válido, obteve erro: %s", errMsg)
		}
		if out.Tipo != CursoTipoGroundSchool || out.Codigo != "C172S" || out.Nome != "Cessna 172S Skyhawk" {
			t.Fatalf("normalização inesperada: %+v", out)
		}
	})

	t.Run("rejeita tipo invalido", func(t *testing.T) {
		_, errMsg := validateCursoRequest(cursoRequest{
			Tipo:   "DESCONHECIDO",
			Codigo: "PPA",
			Nome:   "Piloto Privado",
		})
		if errMsg == "" {
			t.Fatal("esperava erro para tipo inválido")
		}
	})

	t.Run("rejeita codigo invalido", func(t *testing.T) {
		_, errMsg := validateCursoRequest(cursoRequest{
			Tipo:   CursoTipoBancaANAC,
			Codigo: "A",
			Nome:   "Piloto Privado",
		})
		if errMsg == "" {
			t.Fatal("esperava erro para código curto")
		}
	})
}

func TestValidateQuestaoRequest_Referencia(t *testing.T) {
	base := questaoRequest{
		CategoriaID:  "550e8400-e29b-41d4-a716-446655440000",
		Enunciado:    "Qual a Vne?",
		AlternativaA: "120 kt",
		AlternativaB: "140 kt",
		AlternativaC: "163 kt",
		AlternativaD: "180 kt",
		Gabarito:     "C",
		Comentario:   "Conforme POH Seção 2.",
		Referencia:   "  POH C172S Seção 2 — Limitações  ",
	}

	out, errMsg := validateQuestaoRequest(base)
	if errMsg != "" {
		t.Fatalf("esperava válido, obteve %s", errMsg)
	}
	if out.Referencia != "POH C172S Seção 2 — Limitações" {
		t.Fatalf("referência deveria ter sido normalizada, obteve %q", out.Referencia)
	}

	tooLong := base
	tooLong.Referencia = strings.Repeat("x", 161)
	if _, errMsg = validateQuestaoRequest(tooLong); errMsg == "" {
		t.Fatal("esperava erro para referência maior que 160 caracteres")
	}
}

func TestListCategorias_RejectsInvalidCursoID(t *testing.T) {
	h := &Handler{}
	req := httptest.NewRequest(http.MethodGet, "/api/categorias?curso_id=nao-uuid", nil)
	rec := httptest.NewRecorder()

	h.ListCategorias(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("esperava 400 para curso_id inválido, obteve %d", rec.Code)
	}
}

func TestCreateCurso_RejectsInvalidJSONAndTipo(t *testing.T) {
	h := &Handler{}

	req := httptest.NewRequest(http.MethodPost, "/api/admin/cursos", bytes.NewBufferString(`{"tipo":"INVALIDO","codigo":"PPA","nome":"PPA"}`))
	rec := httptest.NewRecorder()
	h.CreateCurso(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("esperava 400 para tipo inválido, obteve %d", rec.Code)
	}
}
