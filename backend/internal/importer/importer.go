package importer

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"aeronautica-simulados/backend/internal/config"
	"aeronautica-simulados/backend/internal/db"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	draftAltPlaceholder    = "[Pendente de revisão]"
	importedCommentDefault = "Questão importada via CLI. Comentário pendente de revisão editorial."
	draftCommentDefault    = "Rascunho importado via CLI. Revisar enunciado, alternativas e gabarito antes de ativar."
)

type RawOption struct {
	Text      string `json:"text"`
	IsCorrect bool   `json:"is_correct"`
}

type RawQuestion struct {
	Number     string      `json:"number"`
	Statement  string      `json:"statement"`
	Options    []RawOption `json:"options"`
	IsComplete bool        `json:"is_complete"`
}

type RawFile struct {
	Questions []RawQuestion `json:"questions"`
}

type PreparedQuestion struct {
	Enunciado    string
	AlternativaA string
	AlternativaB string
	AlternativaC string
	AlternativaD string
	Gabarito     string
	Comentario   string
	Ativa        bool
}

type Summary struct {
	Ativas    int
	Inativas  int
	Ignoradas int
	Erros     int
}

// NormalizeStatement padroniza o enunciado (lowercase e espaços colapsados) para detecção de duplicatas.
func NormalizeStatement(s string) string {
	return strings.Join(strings.Fields(strings.ToLower(s)), " ")
}

// ValidateAndConvert converte uma questão do JSON de entrada para o formato do banco.
// Questões completas (>= 4 opções não vazias, exatamente 1 correta e is_complete=true) ficam ativas;
// as demais entram como inativas (rascunho) com placeholders seguros nas alternativas faltantes.
func ValidateAndConvert(raw RawQuestion) (PreparedQuestion, error) {
	enunciado := strings.TrimSpace(raw.Statement)
	if enunciado == "" {
		return PreparedQuestion{}, errors.New("enunciado vazio")
	}

	var validOpts []RawOption
	for _, opt := range raw.Options {
		txt := strings.TrimSpace(opt.Text)
		if txt == "" {
			continue
		}
		validOpts = append(validOpts, RawOption{
			Text:      txt,
			IsCorrect: opt.IsCorrect,
		})
	}

	letters := []string{"A", "B", "C", "D"}
	alts := [4]string{draftAltPlaceholder, draftAltPlaceholder, draftAltPlaceholder, draftAltPlaceholder}

	correctCount := 0
	correctLetter := "A"
	for i := 0; i < 4 && i < len(validOpts); i++ {
		alts[i] = validOpts[i].Text
		if validOpts[i].IsCorrect {
			correctCount++
			correctLetter = letters[i]
		}
	}

	isReady := raw.IsComplete && len(validOpts) >= 4 && correctCount == 1
	gabarito := "A"
	if correctCount == 1 {
		gabarito = correctLetter
	}

	comentario := importedCommentDefault
	if !isReady {
		comentario = draftCommentDefault
	}

	return PreparedQuestion{
		Enunciado:    enunciado,
		AlternativaA: alts[0],
		AlternativaB: alts[1],
		AlternativaC: alts[2],
		AlternativaD: alts[3],
		Gabarito:     gabarito,
		Comentario:   comentario,
		Ativa:        isReady,
	}, nil
}

// ExpandJSONPaths resolve arquivos .json individuais e/ou diretórios em ordem determinística.
func ExpandJSONPaths(paths []string) ([]string, error) {
	var result []string
	seen := make(map[string]bool)

	for _, p := range paths {
		info, err := os.Stat(p)
		if err != nil {
			return nil, fmt.Errorf("caminho inacessível %q: %w", p, err)
		}
		if info.IsDir() {
			entries, err := os.ReadDir(p)
			if err != nil {
				return nil, fmt.Errorf("erro ao ler diretório %q: %w", p, err)
			}
			var dirFiles []string
			for _, e := range entries {
				if e.IsDir() || !strings.HasSuffix(strings.ToLower(e.Name()), ".json") {
					continue
				}
				dirFiles = append(dirFiles, filepath.Join(p, e.Name()))
			}
			sort.Strings(dirFiles)
			for _, f := range dirFiles {
				if !seen[f] {
					seen[f] = true
					result = append(result, f)
				}
			}
			continue
		}

		if !seen[p] {
			seen[p] = true
			result = append(result, p)
		}
	}

	return result, nil
}

// ImportQuestionsFromReaders processa múltiplos arquivos JSON já abertos e grava no banco sem abortar em itens inválidos.
func ImportQuestionsFromReaders(
	ctx context.Context,
	pool *pgxpool.Pool,
	categoriaID string,
	authorID *string,
	files []string,
) (Summary, error) {
	var summary Summary

	rows, err := pool.Query(ctx, `SELECT enunciado FROM questoes WHERE categoria_id = $1::uuid`, categoriaID)
	if err != nil {
		return summary, fmt.Errorf("erro ao carregar enunciados existentes: %w", err)
	}

	seenStatements := make(map[string]bool)
	for rows.Next() {
		var enunc string
		if err := rows.Scan(&enunc); err != nil {
			rows.Close()
			return summary, fmt.Errorf("erro ao ler enunciado existente: %w", err)
		}
		norm := NormalizeStatement(enunc)
		if norm != "" {
			seenStatements[norm] = true
		}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return summary, fmt.Errorf("erro ao iterar enunciados existentes: %w", err)
	}
	rows.Close()

	for _, filePath := range files {
		rawBytes, err := os.ReadFile(filePath)
		if err != nil {
			fmt.Fprintf(os.Stderr, "[ERRO] falha ao ler %s: %v\n", filePath, err)
			summary.Erros++
			continue
		}

		var parsed RawFile
		if err := json.Unmarshal(rawBytes, &parsed); err != nil {
			fmt.Fprintf(os.Stderr, "[ERRO] JSON inválido em %s: %v\n", filePath, err)
			summary.Erros++
			continue
		}

		for idx, rawQ := range parsed.Questions {
			prep, err := ValidateAndConvert(rawQ)
			if err != nil {
				fmt.Fprintf(os.Stderr, "[ERRO] %s item #%d (%s): %v\n", filePath, idx+1, rawQ.Number, err)
				summary.Erros++
				continue
			}

			norm := NormalizeStatement(prep.Enunciado)
			if seenStatements[norm] {
				summary.Ignoradas++
				continue
			}

			_, err = pool.Exec(
				ctx,
				`INSERT INTO questoes (
					categoria_id, enunciado, alternativa_a, alternativa_b, alternativa_c, alternativa_d,
					gabarito, comentario, ativa, created_by, updated_by, updated_at
				) VALUES (
					$1::uuid, $2, $3, $4, $5, $6,
					$7, $8, $9, $10::uuid, $10::uuid, NOW()
				)`,
				categoriaID,
				prep.Enunciado,
				prep.AlternativaA,
				prep.AlternativaB,
				prep.AlternativaC,
				prep.AlternativaD,
				prep.Gabarito,
				prep.Comentario,
				prep.Ativa,
				authorID,
			)
			if err != nil {
				fmt.Fprintf(os.Stderr, "[ERRO] %s item #%d (%s) ao inserir no banco: %v\n", filePath, idx+1, rawQ.Number, err)
				summary.Erros++
				continue
			}

			seenStatements[norm] = true
			if prep.Ativa {
				summary.Ativas++
			} else {
				summary.Inativas++
			}
		}
	}

	return summary, nil
}

// RunCLI executa o subcomando `import-questions` via linha de comando.
func RunCLI(ctx context.Context, args []string, stdout, stderr io.Writer) int {
	fs := flag.NewFlagSet("import-questions", flag.ContinueOnError)
	fs.SetOutput(stderr)

	licenca := fs.String("licenca", "", "Licença/banca da categoria (ex.: PPA)")
	materia := fs.String("materia", "", "Nome da matéria (ex.: Navegação Aérea)")
	authorEmail := fs.String("author-email", "", "E-mail opcional do autor para auditoria (created_by/updated_by)")

	if err := fs.Parse(args); err != nil {
		return 2
	}

	lic := strings.TrimSpace(*licenca)
	mat := strings.TrimSpace(*materia)
	if lic == "" || mat == "" || fs.NArg() == 0 {
		fmt.Fprintln(stderr, "Uso: /app/api import-questions --licenca=<LICENCA> --materia=<MATERIA> [--author-email=<EMAIL>] <arquivo.json|diretorio>...")
		return 2
	}

	files, err := ExpandJSONPaths(fs.Args())
	if err != nil {
		fmt.Fprintf(stderr, "Erro nos caminhos informados: %v\n", err)
		return 1
	}
	if len(files) == 0 {
		fmt.Fprintln(stderr, "Nenhum arquivo .json encontrado nos caminhos informados.")
		return 1
	}

	cfg, err := config.Load()
	if err != nil {
		fmt.Fprintf(stderr, "Erro de configuração: %v\n", err)
		return 1
	}

	pool, err := db.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		fmt.Fprintf(stderr, "Erro ao conectar ao PostgreSQL: %v\n", err)
		return 1
	}
	defer pool.Close()

	if err := db.RunMigrations(ctx, pool, cfg.MigrationsDir, cfg.MigrationsIncludeSeed); err != nil {
		fmt.Fprintf(stderr, "Erro ao executar migrações: %v\n", err)
		return 1
	}

	var categoriaID string
	err = pool.QueryRow(
		ctx,
		`SELECT id::text FROM categorias WHERE UPPER(licenca) = UPPER($1) AND LOWER(materia) = LOWER($2)`,
		lic,
		mat,
	).Scan(&categoriaID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			fmt.Fprintf(stderr, "Categoria não encontrada para licença %q e matéria %q.\n", lic, mat)
			return 1
		}
		fmt.Fprintf(stderr, "Erro ao buscar categoria: %v\n", err)
		return 1
	}

	var authorID *string
	if email := strings.ToLower(strings.TrimSpace(*authorEmail)); email != "" {
		var uid string
		err := pool.QueryRow(ctx, `SELECT id::text FROM usuarios WHERE LOWER(email) = $1`, email).Scan(&uid)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				fmt.Fprintf(stderr, "Usuário autor %q não encontrado.\n", email)
				return 1
			}
			fmt.Fprintf(stderr, "Erro ao buscar autor %q: %v\n", email, err)
			return 1
		}
		authorID = &uid
	}

	summary, err := ImportQuestionsFromReaders(ctx, pool, categoriaID, authorID, files)
	if err != nil {
		fmt.Fprintf(stderr, "Falha na importação: %v\n", err)
		return 1
	}

	fmt.Fprintf(
		stdout,
		"Importação concluída (%d arquivo(s)): ativas=%d, inativas/rascunho=%d, ignoradas (duplicadas)=%d, erros=%d\n",
		len(files),
		summary.Ativas,
		summary.Inativas,
		summary.Ignoradas,
		summary.Erros,
	)
	return 0
}
