package importer

import (
	"os"
	"path/filepath"
	"testing"
)

func TestNormalizeStatement(t *testing.T) {
	a := NormalizeStatement("  Qual é a   PRESSÃO padrão\n ao nível do mar? ")
	b := NormalizeStatement("qual é a pressão padrão ao nível do mar?")
	if a != b {
		t.Fatalf("esperava normalizações iguais, obteve %q e %q", a, b)
	}
}

func TestValidateAndConvert(t *testing.T) {
	t.Run("questão completa válida entra ativa", func(t *testing.T) {
		q, err := ValidateAndConvert(RawQuestion{
			Number:     "1",
			Statement:  "Na atmosfera padrão (ISA), qual a temperatura ao nível do mar?",
			IsComplete: true,
			Options: []RawOption{
				{Text: "20 °C", IsCorrect: false},
				{Text: "15 °C", IsCorrect: true},
				{Text: "10 °C", IsCorrect: false},
				{Text: "0 °C", IsCorrect: false},
			},
		})
		if err != nil {
			t.Fatalf("erro inesperado: %v", err)
		}
		if !q.Ativa || q.Gabarito != "B" {
			t.Fatalf("esperava Ativa=true e Gabarito=B, obteve Ativa=%v Gabarito=%s", q.Ativa, q.Gabarito)
		}
	})

	t.Run("is_complete false entra inativa como rascunho", func(t *testing.T) {
		q, err := ValidateAndConvert(RawQuestion{
			Number:     "2",
			Statement:  "Questão em revisão",
			IsComplete: false,
			Options: []RawOption{
				{Text: "Alt A", IsCorrect: true},
				{Text: "Alt B", IsCorrect: false},
			},
		})
		if err != nil {
			t.Fatalf("erro inesperado: %v", err)
		}
		if q.Ativa {
			t.Fatalf("esperava Ativa=false para rascunho")
		}
		if q.AlternativaC != draftAltPlaceholder || q.AlternativaD != draftAltPlaceholder {
			t.Fatalf("esperava placeholders nas alternativas faltantes, obteve C=%q D=%q", q.AlternativaC, q.AlternativaD)
		}
	})

	t.Run("gabarito ausente ou ambíguo entra inativa sem abortar", func(t *testing.T) {
		q, err := ValidateAndConvert(RawQuestion{
			Number:     "3",
			Statement:  "Questão sem gabarito único",
			IsComplete: true,
			Options: []RawOption{
				{Text: "A", IsCorrect: true},
				{Text: "B", IsCorrect: true},
				{Text: "C", IsCorrect: false},
				{Text: "D", IsCorrect: false},
			},
		})
		if err != nil {
			t.Fatalf("erro inesperado: %v", err)
		}
		if q.Ativa {
			t.Fatalf("esperava Ativa=false quando há múltiplas opções corretas")
		}
	})

	t.Run("enunciado vazio retorna erro de item", func(t *testing.T) {
		_, err := ValidateAndConvert(RawQuestion{
			Number:     "4",
			Statement:  "   ",
			IsComplete: true,
		})
		if err == nil {
			t.Fatalf("esperava erro para enunciado vazio")
		}
	})
}

func TestExpandJSONPaths(t *testing.T) {
	dir := t.TempDir()
	_ = os.WriteFile(filepath.Join(dir, "b.json"), []byte("{}"), 0o600)
	_ = os.WriteFile(filepath.Join(dir, "a.json"), []byte("{}"), 0o600)
	_ = os.WriteFile(filepath.Join(dir, "notes.txt"), []byte("ignore"), 0o600)

	got, err := ExpandJSONPaths([]string{dir})
	if err != nil {
		t.Fatalf("ExpandJSONPaths erro: %v", err)
	}
	if len(got) != 2 || filepath.Base(got[0]) != "a.json" || filepath.Base(got[1]) != "b.json" {
		t.Fatalf("arquivos inesperados: %+v", got)
	}
}
