package db

import (
	"context"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

const migrationAdvisoryLockID int64 = 74613001

// MigrationFile representa um arquivo .sql de migração ordenado por versão.
type MigrationFile struct {
	Version string
	Path    string
}

// CollectMigrations lista e ordena lexicograficamente os arquivos .sql em dir.
// Quando includeSeed é false, ignora explicitamente 002_seed.sql.
func CollectMigrations(dir string, includeSeed bool) ([]MigrationFile, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, fmt.Errorf("falha ao ler diretório de migrações %q: %w", dir, err)
	}

	var files []MigrationFile
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		if !strings.HasSuffix(name, ".sql") {
			continue
		}
		if !includeSeed && name == "002_seed.sql" {
			continue
		}
		files = append(files, MigrationFile{
			Version: name,
			Path:    filepath.Join(dir, name),
		})
	}

	sort.Slice(files, func(i, j int) bool {
		return files[i].Version < files[j].Version
	})

	return files, nil
}

// RunMigrations aplica migrações pendentes de dir sob pg_advisory_lock e registra em public.schema_migrations.
func RunMigrations(ctx context.Context, pool *pgxpool.Pool, dir string, includeSeed bool) error {
	files, err := CollectMigrations(dir, includeSeed)
	if err != nil {
		return err
	}

	conn, err := pool.Acquire(ctx)
	if err != nil {
		return fmt.Errorf("falha ao adquirir conexão para migrações: %w", err)
	}
	defer conn.Release()

	if _, err := conn.Exec(ctx, "SELECT pg_advisory_lock($1)", migrationAdvisoryLockID); err != nil {
		return fmt.Errorf("falha ao adquirir lock de migrações: %w", err)
	}
	defer func() {
		_, _ = conn.Exec(context.Background(), "SELECT pg_advisory_unlock($1)", migrationAdvisoryLockID)
	}()

	if _, err := conn.Exec(ctx, `
		CREATE TABLE IF NOT EXISTS public.schema_migrations (
			version TEXT PRIMARY KEY,
			applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)
	`); err != nil {
		return fmt.Errorf("falha ao garantir tabela public.schema_migrations: %w", err)
	}

	rows, err := conn.Query(ctx, "SELECT version FROM public.schema_migrations")
	if err != nil {
		return fmt.Errorf("falha ao consultar migrações aplicadas: %w", err)
	}

	applied := make(map[string]bool)
	for rows.Next() {
		var version string
		if err := rows.Scan(&version); err != nil {
			rows.Close()
			return fmt.Errorf("falha ao ler versão aplicada: %w", err)
		}
		applied[version] = true
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return fmt.Errorf("erro ao iterar migrações aplicadas: %w", err)
	}
	rows.Close()

	for _, mf := range files {
		if applied[mf.Version] {
			continue
		}

		sqlBytes, err := os.ReadFile(mf.Path)
		if err != nil {
			return fmt.Errorf("falha ao ler migração %s: %w", mf.Version, err)
		}

		tx, err := conn.Begin(ctx)
		if err != nil {
			return fmt.Errorf("falha ao iniciar transação para %s: %w", mf.Version, err)
		}

		if _, err := tx.Exec(ctx, string(sqlBytes)); err != nil {
			_ = tx.Rollback(ctx)
			return fmt.Errorf("falha ao executar migração %s: %w", mf.Version, err)
		}

		if _, err := tx.Exec(ctx, "INSERT INTO public.schema_migrations (version) VALUES ($1)", mf.Version); err != nil {
			_ = tx.Rollback(ctx)
			return fmt.Errorf("falha ao registrar migração %s: %w", mf.Version, err)
		}

		if err := tx.Commit(ctx); err != nil {
			return fmt.Errorf("falha ao confirmar migração %s: %w", mf.Version, err)
		}

		log.Printf("migração aplicada: %s", mf.Version)
	}

	return nil
}
