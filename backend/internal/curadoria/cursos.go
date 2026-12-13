package curadoria

import (
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	CursoTipoBancaANAC    = "BANCA_ANAC"
	CursoTipoGroundSchool = "GROUND_SCHOOL"
	CursoTipoOperacional  = "OPERACIONAL"
)

var cursoCodigoRegex = regexp.MustCompile(`^[A-Z0-9][A-Z0-9_-]{1,31}$`)

type CursoResponse struct {
	ID                  string    `json:"id"`
	Tipo                string    `json:"tipo"`
	Codigo              string    `json:"codigo"`
	Nome                string    `json:"nome"`
	Descricao           string    `json:"descricao"`
	Fabricante          string    `json:"fabricante"`
	Ativo               bool      `json:"ativo"`
	Ordem               int       `json:"ordem"`
	TotalCategorias     int       `json:"total_categorias"`
	TotalQuestoesAtivas int       `json:"total_questoes_ativas"`
	CriadoEm            time.Time `json:"criado_em"`
	AtualizadoEm        time.Time `json:"atualizado_em"`
}

type cursoRequest struct {
	Tipo       string `json:"tipo"`
	Codigo     string `json:"codigo"`
	Nome       string `json:"nome"`
	Descricao  string `json:"descricao"`
	Fabricante string `json:"fabricante"`
	Ativo      *bool  `json:"ativo,omitempty"`
	Ordem      int    `json:"ordem"`
}

func validateCursoRequest(req cursoRequest) (cursoRequest, string) {
	out := cursoRequest{
		Tipo:       strings.ToUpper(strings.TrimSpace(req.Tipo)),
		Codigo:     strings.ToUpper(strings.TrimSpace(req.Codigo)),
		Nome:       strings.TrimSpace(req.Nome),
		Descricao:  strings.TrimSpace(req.Descricao),
		Fabricante: strings.TrimSpace(req.Fabricante),
		Ativo:      req.Ativo,
		Ordem:      req.Ordem,
	}

	switch out.Tipo {
	case CursoTipoBancaANAC, CursoTipoGroundSchool, CursoTipoOperacional:
	default:
		return out, "Tipo de curso inválido. Valores aceitos: BANCA_ANAC, GROUND_SCHOOL ou OPERACIONAL."
	}

	if !cursoCodigoRegex.MatchString(out.Codigo) {
		return out, "Código do curso inválido (use 2 a 32 caracteres: letras, números, '-' ou '_')."
	}

	nomeLen := utf8.RuneCountInString(out.Nome)
	if nomeLen < 2 || nomeLen > 120 {
		return out, "Informe um nome de curso válido (entre 2 e 120 caracteres)."
	}

	if utf8.RuneCountInString(out.Fabricante) > 80 {
		return out, "Fabricante/órgão deve ter no máximo 80 caracteres."
	}

	if utf8.RuneCountInString(out.Descricao) > 1000 {
		return out, "Descrição deve ter no máximo 1000 caracteres."
	}

	return out, ""
}

// ListCursosPublic trata GET /api/cursos (lista cursos ativos para alunos e curadores).
func (h *Handler) ListCursosPublic(w http.ResponseWriter, r *http.Request) {
	h.listCursos(w, r, true)
}

// ListCursosAdmin trata GET /api/admin/cursos (lista todos os cursos, ativos e inativos).
func (h *Handler) ListCursosAdmin(w http.ResponseWriter, r *http.Request) {
	h.listCursos(w, r, false)
}

func (h *Handler) listCursos(w http.ResponseWriter, r *http.Request, onlyActive bool) {
	whereClause := ""
	if onlyActive {
		whereClause = "WHERE cur.ativo = TRUE"
	}

	query := `
		SELECT cur.id::text, cur.tipo, cur.codigo, cur.nome, cur.descricao, cur.fabricante,
		       cur.ativo, cur.ordem, cur.criado_em, cur.atualizado_em,
		       COUNT(DISTINCT c.id) FILTER (WHERE c.ativa = TRUE)::int AS total_categorias,
		       COUNT(q.id) FILTER (WHERE q.ativa = TRUE AND c.ativa = TRUE)::int AS total_questoes_ativas
		FROM public.cursos cur
		LEFT JOIN public.categorias c ON c.curso_id = cur.id
		LEFT JOIN public.questoes q ON q.categoria_id = c.id
		` + whereClause + `
		GROUP BY cur.id, cur.tipo, cur.codigo, cur.nome, cur.descricao, cur.fabricante,
		         cur.ativo, cur.ordem, cur.criado_em, cur.atualizado_em
		ORDER BY cur.tipo ASC, cur.ordem ASC, cur.nome ASC`

	rows, err := h.pool.Query(r.Context(), query)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao listar cursos.")
		return
	}
	defer rows.Close()

	cursos := make([]CursoResponse, 0)
	for rows.Next() {
		var cur CursoResponse
		if err := rows.Scan(
			&cur.ID,
			&cur.Tipo,
			&cur.Codigo,
			&cur.Nome,
			&cur.Descricao,
			&cur.Fabricante,
			&cur.Ativo,
			&cur.Ordem,
			&cur.CriadoEm,
			&cur.AtualizadoEm,
			&cur.TotalCategorias,
			&cur.TotalQuestoesAtivas,
		); err != nil {
			writeJSONError(w, http.StatusInternalServerError, "Erro ao ler cursos.")
			return
		}
		cursos = append(cursos, cur)
	}
	if err := rows.Err(); err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao processar cursos.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"cursos": cursos,
	})
}

// CreateCurso trata POST /api/admin/cursos.
func (h *Handler) CreateCurso(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	var req cursoRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	sanitized, errMsg := validateCursoRequest(req)
	if errMsg != "" {
		writeJSONError(w, http.StatusBadRequest, errMsg)
		return
	}

	ativo := true
	if sanitized.Ativo != nil {
		ativo = *sanitized.Ativo
	}

	var cur CursoResponse
	err := h.pool.QueryRow(
		r.Context(),
		`INSERT INTO public.cursos (tipo, codigo, nome, descricao, fabricante, ativo, ordem)
		 VALUES ($1, $2, $3, $4, $5, $6, $7)
		 RETURNING id::text, tipo, codigo, nome, descricao, fabricante, ativo, ordem, criado_em, atualizado_em`,
		sanitized.Tipo,
		sanitized.Codigo,
		sanitized.Nome,
		sanitized.Descricao,
		sanitized.Fabricante,
		ativo,
		sanitized.Ordem,
	).Scan(
		&cur.ID,
		&cur.Tipo,
		&cur.Codigo,
		&cur.Nome,
		&cur.Descricao,
		&cur.Fabricante,
		&cur.Ativo,
		&cur.Ordem,
		&cur.CriadoEm,
		&cur.AtualizadoEm,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			writeJSONError(w, http.StatusConflict, "Já existe um curso cadastrado com este código.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao criar curso.")
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"curso": cur,
	})
}

// UpdateCurso trata PUT /api/admin/cursos/{id}.
func (h *Handler) UpdateCurso(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	if !isValidUUID(id) {
		writeJSONError(w, http.StatusBadRequest, "ID do curso inválido.")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	var req cursoRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	sanitized, errMsg := validateCursoRequest(req)
	if errMsg != "" {
		writeJSONError(w, http.StatusBadRequest, errMsg)
		return
	}

	var cur CursoResponse
	err := h.pool.QueryRow(
		r.Context(),
		`UPDATE public.cursos
		 SET tipo = $1,
		     codigo = $2,
		     nome = $3,
		     descricao = $4,
		     fabricante = $5,
		     ativo = COALESCE($6::boolean, ativo),
		     ordem = $7,
		     atualizado_em = NOW()
		 WHERE id = $8::uuid
		 RETURNING id::text, tipo, codigo, nome, descricao, fabricante, ativo, ordem, criado_em, atualizado_em`,
		sanitized.Tipo,
		sanitized.Codigo,
		sanitized.Nome,
		sanitized.Descricao,
		sanitized.Fabricante,
		sanitized.Ativo,
		sanitized.Ordem,
		id,
	).Scan(
		&cur.ID,
		&cur.Tipo,
		&cur.Codigo,
		&cur.Nome,
		&cur.Descricao,
		&cur.Fabricante,
		&cur.Ativo,
		&cur.Ordem,
		&cur.CriadoEm,
		&cur.AtualizadoEm,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSONError(w, http.StatusNotFound, "Curso não encontrado.")
			return
		}
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			writeJSONError(w, http.StatusConflict, "Já existe outro curso com este código.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao atualizar curso.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"curso": cur,
	})
}

// DeleteCurso trata DELETE /api/admin/cursos/{id} (bloqueia com 409 se houver categorias vinculadas).
func (h *Handler) DeleteCurso(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	if !isValidUUID(id) {
		writeJSONError(w, http.StatusBadRequest, "ID do curso inválido.")
		return
	}

	var vinculados int
	if err := h.pool.QueryRow(
		r.Context(),
		`SELECT COUNT(*)::int FROM public.categorias WHERE curso_id = $1::uuid`,
		id,
	).Scan(&vinculados); err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao verificar vínculos do curso.")
		return
	}
	if vinculados > 0 {
		writeJSONError(
			w,
			http.StatusConflict,
			"Este curso possui categorias vinculadas. Desative-o ou desvincule as categorias antes de excluir.",
		)
		return
	}

	tag, err := h.pool.Exec(
		r.Context(),
		`DELETE FROM public.cursos WHERE id = $1::uuid`,
		id,
	)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao excluir curso.")
		return
	}
	if tag.RowsAffected() == 0 {
		writeJSONError(w, http.StatusNotFound, "Curso não encontrado.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{
		"status": "deleted",
	})
}
