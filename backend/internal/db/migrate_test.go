package db

import (
	"os"
	"path/filepath"
	"testing"
)

func TestCollectMigrations(t *testing.T) {
	dir := t.TempDir()
	filesToCreate := []string{
		"003_questoes_imagens.sql",
		"001_init.sql",
		"002_seed.sql",
		"README.md",
	}
	for _, name := range filesToCreate {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("-- test\n"), 0o600); err != nil {
			t.Fatalf("erro ao criar arquivo temporário %s: %v", name, err)
		}
	}
	if err := os.Mkdir(filepath.Join(dir, "subdir.sql"), 0o750); err != nil {
		t.Fatalf("erro ao criar subdiretório: %v", err)
	}

	t.Run("sem seed (produção)", func(t *testing.T) {
		got, err := CollectMigrations(dir, false)
		if err != nil {
			t.Fatalf("CollectMigrations retornou erro inesperado: %v", err)
		}
		if len(got) != 2 {
			t.Fatalf("esperava 2 migrações, obteve %d: %+v", len(got), got)
		}
		if got[0].Version != "001_init.sql" || got[1].Version != "003_questoes_imagens.sql" {
			t.Fatalf("ordem ou filtro inesperado: %+v", got)
		}
	})

	t.Run("com seed (desenvolvimento)", func(t *testing.T) {
		got, err := CollectMigrations(dir, true)
		if err != nil {
			t.Fatalf("CollectMigrations retornou erro inesperado: %v", err)
		}
		if len(got) != 3 {
			t.Fatalf("esperava 3 migrações, obteve %d: %+v", len(got), got)
		}
		if got[0].Version != "001_init.sql" || got[1].Version != "002_seed.sql" || got[2].Version != "003_questoes_imagens.sql" {
			t.Fatalf("ordem inesperada: %+v", got)
		}
	})
}
