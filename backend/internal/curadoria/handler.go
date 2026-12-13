package curadoria

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"aeronautica-simulados/backend/internal/auth"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	uuidRegex           = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
	uploadImageURLRegex = regexp.MustCompile(`^/uploads/[0-9a-fA-F-]+\.(jpg|jpeg|png|webp)$`)
)

type Handler struct {
	pool       *pgxpool.Pool
	uploadsDir string
}

func NewHandler(pool *pgxpool.Pool, uploadsDir string) *Handler {
	return &Handler{
		pool:       pool,
		uploadsDir: uploadsDir,
	}
}

type CategoriaResponse struct {
	ID                  string    `json:"id"`
	Licenca             string    `json:"licenca"`
	Materia             string    `json:"materia"`
	Ativa               bool      `json:"ativa"`
	CursoID             *string   `json:"curso_id"`
	CursoNome           *string   `json:"curso_nome"`
	CursoTipo           *string   `json:"curso_tipo"`
	TotalQuestoesAtivas int       `json:"total_questoes_ativas"`
	CriadoEm            time.Time `json:"criado_em"`
}

type createCategoriaRequest struct {
	Licenca string  `json:"licenca"`
	Materia string  `json:"materia"`
	CursoID *string `json:"curso_id,omitempty"`
}

type updateCategoriaRequest struct {
	Licenca string  `json:"licenca"`
	Materia string  `json:"materia"`
	CursoID *string `json:"curso_id,omitempty"`
	Ativa   *bool   `json:"ativa,omitempty"`
}

type QuestaoResponse struct {
	ID                    string     `json:"id"`
	CategoriaID           string     `json:"categoria_id"`
	CategoriaLicenca      string     `json:"categoria_licenca"`
	CategoriaMateria      string     `json:"categoria_materia"`
	Enunciado             string     `json:"enunciado"`
	EnunciadoImagemURL    *string    `json:"enunciado_imagem_url"`
	AlternativaA          string     `json:"alternativa_a"`
	AlternativaAImagemURL *string    `json:"alternativa_a_imagem_url"`
	AlternativaB          string     `json:"alternativa_b"`
	AlternativaBImagemURL *string    `json:"alternativa_b_imagem_url"`
	AlternativaC          string     `json:"alternativa_c"`
	AlternativaCImagemURL *string    `json:"alternativa_c_imagem_url"`
	AlternativaD          string     `json:"alternativa_d"`
	AlternativaDImagemURL *string    `json:"alternativa_d_imagem_url"`
	Gabarito              string     `json:"gabarito"`
	Comentario            string     `json:"comentario"`
	ComentarioImagemURL   *string    `json:"comentario_imagem_url"`
	Referencia            string     `json:"referencia"`
	Ativa                 bool       `json:"ativa"`
	CreatedBy             *string    `json:"created_by"`
	UpdatedBy             *string    `json:"updated_by"`
	UpdatedByName         *string    `json:"updated_by_name"`
	UpdatedAt             *time.Time `json:"updated_at"`
	CriadoEm              time.Time  `json:"criado_em"`
	AtualizadoEm          time.Time  `json:"atualizado_em"`
}

type questaoRequest struct {
	CategoriaID           string  `json:"categoria_id"`
	Enunciado             string  `json:"enunciado"`
	EnunciadoImagemURL    *string `json:"enunciado_imagem_url"`
	AlternativaA          string  `json:"alternativa_a"`
	AlternativaAImagemURL *string `json:"alternativa_a_imagem_url"`
	AlternativaB          string  `json:"alternativa_b"`
	AlternativaBImagemURL *string `json:"alternativa_b_imagem_url"`
	AlternativaC          string  `json:"alternativa_c"`
	AlternativaCImagemURL *string `json:"alternativa_c_imagem_url"`
	AlternativaD          string  `json:"alternativa_d"`
	AlternativaDImagemURL *string `json:"alternativa_d_imagem_url"`
	Gabarito              string  `json:"gabarito"`
	Comentario            string  `json:"comentario"`
	ComentarioImagemURL   *string `json:"comentario_imagem_url"`
	Referencia            string  `json:"referencia"`
	Ativa                 *bool   `json:"ativa,omitempty"`
}

func normalizeOptionalUUID(raw *string, fieldLabel string) (*string, string) {
	if raw == nil {
		return nil, ""
	}
	val := strings.TrimSpace(*raw)
	if val == "" {
		return nil, ""
	}
	if !isValidUUID(val) {
		return nil, fmt.Sprintf("ID de %s inválido.", fieldLabel)
	}
	lower := strings.ToLower(val)
	return &lower, ""
}

// ListCategorias lista todas as categorias ativas (com filtro opcional ?curso_id=) e contagem de questões ativas.
func (h *Handler) ListCategorias(w http.ResponseWriter, r *http.Request) {
	cursoID := strings.TrimSpace(r.URL.Query().Get("curso_id"))
	args := []any{true}
	whereCurso := ""
	if cursoID != "" {
		if !isValidUUID(cursoID) {
			writeJSONError(w, http.StatusBadRequest, "Parâmetro curso_id inválido.")
			return
		}
		args = append(args, strings.ToLower(cursoID))
		whereCurso = " AND c.curso_id = $2::uuid"
	}

	rows, err := h.pool.Query(
		r.Context(),
		`SELECT c.id::text, c.licenca, c.materia, c.ativa,
		        c.curso_id::text, cur.nome, cur.tipo,
		        c.criado_em,
		        COUNT(q.id)::int AS total_questoes_ativas
		 FROM categorias c
		 LEFT JOIN public.cursos cur ON cur.id = c.curso_id
		 LEFT JOIN questoes q ON q.categoria_id = c.id AND q.ativa = $1
		 WHERE c.ativa = $1`+whereCurso+`
		 GROUP BY c.id, c.licenca, c.materia, c.ativa, c.curso_id, cur.nome, cur.tipo, c.criado_em
		 ORDER BY c.licenca ASC, c.materia ASC`,
		args...,
	)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao listar categorias.")
		return
	}
	defer rows.Close()

	categorias := make([]CategoriaResponse, 0)
	for rows.Next() {
		var c CategoriaResponse
		if err := rows.Scan(
			&c.ID, &c.Licenca, &c.Materia, &c.Ativa,
			&c.CursoID, &c.CursoNome, &c.CursoTipo,
			&c.CriadoEm, &c.TotalQuestoesAtivas,
		); err != nil {
			writeJSONError(w, http.StatusInternalServerError, "Erro ao ler categorias.")
			return
		}
		categorias = append(categorias, c)
	}
	if err := rows.Err(); err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao processar categorias.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"categorias": categorias,
	})
}

// CreateCategoria cria uma nova combinação de licença + matéria vinculada opcionalmente a um curso (somente ADMIN).
func (h *Handler) CreateCategoria(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	var req createCategoriaRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	licenca := strings.ToUpper(strings.TrimSpace(req.Licenca))
	materia := strings.TrimSpace(req.Materia)
	cursoID, cursoErr := normalizeOptionalUUID(req.CursoID, "curso")
	if cursoErr != "" {
		writeJSONError(w, http.StatusBadRequest, cursoErr)
		return
	}

	if utf8.RuneCountInString(licenca) < 2 || utf8.RuneCountInString(licenca) > 20 {
		writeJSONError(w, http.StatusBadRequest, "Informe uma licença válida (entre 2 e 20 caracteres).")
		return
	}
	if utf8.RuneCountInString(materia) < 2 || utf8.RuneCountInString(materia) > 120 {
		writeJSONError(w, http.StatusBadRequest, "Informe uma matéria válida (entre 2 e 120 caracteres).")
		return
	}

	var cat CategoriaResponse
	err := h.pool.QueryRow(
		r.Context(),
		`WITH inserted AS (
			INSERT INTO categorias (licenca, materia, ativa, curso_id)
			VALUES ($1, $2, $3, $4::uuid)
			RETURNING id, licenca, materia, ativa, curso_id, criado_em
		)
		SELECT i.id::text, i.licenca, i.materia, i.ativa,
		       i.curso_id::text, cur.nome, cur.tipo,
		       i.criado_em
		FROM inserted i
		LEFT JOIN public.cursos cur ON cur.id = i.curso_id`,
		licenca,
		materia,
		true,
		cursoID,
	).Scan(&cat.ID, &cat.Licenca, &cat.Materia, &cat.Ativa, &cat.CursoID, &cat.CursoNome, &cat.CursoTipo, &cat.CriadoEm)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			writeJSONError(w, http.StatusConflict, "Esta categoria (licença + matéria) já existe.")
			return
		}
		if errors.As(err, &pgErr) && pgErr.Code == "23503" {
			writeJSONError(w, http.StatusBadRequest, "Curso informado não encontrado.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao criar categoria.")
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"categoria": cat,
	})
}

// UpdateCategoria atualiza licença, matéria e vínculo de curso de uma categoria (somente ADMIN).
func (h *Handler) UpdateCategoria(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	if !isValidUUID(id) {
		writeJSONError(w, http.StatusBadRequest, "ID da categoria inválido.")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	var req updateCategoriaRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	licenca := strings.ToUpper(strings.TrimSpace(req.Licenca))
	materia := strings.TrimSpace(req.Materia)
	cursoID, cursoErr := normalizeOptionalUUID(req.CursoID, "curso")
	if cursoErr != "" {
		writeJSONError(w, http.StatusBadRequest, cursoErr)
		return
	}

	if utf8.RuneCountInString(licenca) < 2 || utf8.RuneCountInString(licenca) > 20 {
		writeJSONError(w, http.StatusBadRequest, "Informe uma licença válida (entre 2 e 20 caracteres).")
		return
	}
	if utf8.RuneCountInString(materia) < 2 || utf8.RuneCountInString(materia) > 120 {
		writeJSONError(w, http.StatusBadRequest, "Informe uma matéria válida (entre 2 e 120 caracteres).")
		return
	}

	var cat CategoriaResponse
	err := h.pool.QueryRow(
		r.Context(),
		`WITH updated AS (
			UPDATE categorias
			SET licenca = $1,
			    materia = $2,
			    curso_id = $3::uuid,
			    ativa = COALESCE($4::boolean, ativa)
			WHERE id = $5::uuid
			RETURNING id, licenca, materia, ativa, curso_id, criado_em
		)
		SELECT u.id::text, u.licenca, u.materia, u.ativa,
		       u.curso_id::text, cur.nome, cur.tipo,
		       u.criado_em
		FROM updated u
		LEFT JOIN public.cursos cur ON cur.id = u.curso_id`,
		licenca,
		materia,
		cursoID,
		req.Ativa,
		id,
	).Scan(&cat.ID, &cat.Licenca, &cat.Materia, &cat.Ativa, &cat.CursoID, &cat.CursoNome, &cat.CursoTipo, &cat.CriadoEm)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSONError(w, http.StatusNotFound, "Categoria não encontrada.")
			return
		}
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			writeJSONError(w, http.StatusConflict, "Já existe outra categoria com esta licença e matéria.")
			return
		}
		if errors.As(err, &pgErr) && pgErr.Code == "23503" {
			writeJSONError(w, http.StatusBadRequest, "Curso informado não encontrado.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao atualizar categoria.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"categoria": cat,
	})
}

type PaginationMeta struct {
	Page       int `json:"page"`
	PageSize   int `json:"page_size"`
	Total      int `json:"total"`
	TotalPages int `json:"total_pages"`
}

func parsePagination(pageRaw, pageSizeRaw string) (page, pageSize, offset int, errMsg string) {
	page = 1
	if raw := strings.TrimSpace(pageRaw); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 1 {
			return 0, 0, 0, "Parâmetro page deve ser um inteiro maior ou igual a 1."
		}
		page = parsed
	}

	pageSize = 20
	if raw := strings.TrimSpace(pageSizeRaw); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 1 || parsed > 100 {
			return 0, 0, 0, "Parâmetro page_size deve ser um inteiro entre 1 e 100."
		}
		pageSize = parsed
	}

	offset = (page - 1) * pageSize
	return page, pageSize, offset, ""
}

func calcTotalPages(total, pageSize int) int {
	if total <= 0 || pageSize <= 0 {
		return 0
	}
	return (total + pageSize - 1) / pageSize
}

// ListQuestoes lista questões paginadas com filtros opcionais por categoria_id, ativa, busca, page e page_size.
func (h *Handler) ListQuestoes(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	page, pageSize, offset, errMsg := parsePagination(query.Get("page"), query.Get("page_size"))
	if errMsg != "" {
		writeJSONError(w, http.StatusBadRequest, errMsg)
		return
	}

	categoriaID := strings.TrimSpace(query.Get("categoria_id"))
	ativaRaw := strings.TrimSpace(query.Get("ativa"))
	busca := strings.TrimSpace(query.Get("busca"))
	if busca == "" {
		busca = strings.TrimSpace(query.Get("q"))
	}

	conditions := make([]string, 0, 3)
	args := make([]any, 0, 3)

	if categoriaID != "" {
		if !isValidUUID(categoriaID) {
			writeJSONError(w, http.StatusBadRequest, "Parâmetro categoria_id inválido.")
			return
		}
		args = append(args, categoriaID)
		conditions = append(conditions, fmt.Sprintf("q.categoria_id = $%d::uuid", len(args)))
	}

	if ativaRaw != "" {
		ativaVal, err := strconv.ParseBool(ativaRaw)
		if err != nil {
			writeJSONError(w, http.StatusBadRequest, "Parâmetro ativa deve ser true ou false.")
			return
		}
		args = append(args, ativaVal)
		conditions = append(conditions, fmt.Sprintf("q.ativa = $%d", len(args)))
	}

	if busca != "" {
		args = append(args, "%"+busca+"%")
		conditions = append(conditions, fmt.Sprintf("q.enunciado ILIKE $%d", len(args)))
	}

	whereClause := ""
	if len(conditions) > 0 {
		whereClause = " WHERE " + strings.Join(conditions, " AND ")
	}

	var total int
	countQuery := "SELECT COUNT(*)::int FROM questoes q" + whereClause
	if err := h.pool.QueryRow(r.Context(), countQuery, args...).Scan(&total); err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao contar questões.")
		return
	}

	args = append(args, pageSize, offset)
	sqlQuery := `
		SELECT q.id::text, q.categoria_id::text, c.licenca, c.materia,
		       q.enunciado, q.enunciado_imagem_url,
		       q.alternativa_a, q.alternativa_a_imagem_url,
		       q.alternativa_b, q.alternativa_b_imagem_url,
		       q.alternativa_c, q.alternativa_c_imagem_url,
		       q.alternativa_d, q.alternativa_d_imagem_url,
		       q.gabarito, q.comentario, q.comentario_imagem_url, q.referencia,
		       q.ativa, q.created_by::text, q.updated_by::text, u.nome, q.updated_at,
		       q.criado_em, q.atualizado_em
		FROM questoes q
		JOIN categorias c ON c.id = q.categoria_id
		LEFT JOIN usuarios u ON u.id = q.updated_by` + whereClause +
		fmt.Sprintf(" ORDER BY q.criado_em DESC, q.id DESC LIMIT $%d OFFSET $%d", len(args)-1, len(args))

	rows, err := h.pool.Query(r.Context(), sqlQuery, args...)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao listar questões.")
		return
	}
	defer rows.Close()

	questoes := make([]QuestaoResponse, 0)
	for rows.Next() {
		var q QuestaoResponse
		if err := rows.Scan(
			&q.ID,
			&q.CategoriaID,
			&q.CategoriaLicenca,
			&q.CategoriaMateria,
			&q.Enunciado,
			&q.EnunciadoImagemURL,
			&q.AlternativaA,
			&q.AlternativaAImagemURL,
			&q.AlternativaB,
			&q.AlternativaBImagemURL,
			&q.AlternativaC,
			&q.AlternativaCImagemURL,
			&q.AlternativaD,
			&q.AlternativaDImagemURL,
			&q.Gabarito,
			&q.Comentario,
			&q.ComentarioImagemURL,
			&q.Referencia,
			&q.Ativa,
			&q.CreatedBy,
			&q.UpdatedBy,
			&q.UpdatedByName,
			&q.UpdatedAt,
			&q.CriadoEm,
			&q.AtualizadoEm,
		); err != nil {
			writeJSONError(w, http.StatusInternalServerError, "Erro ao ler questões.")
			return
		}
		questoes = append(questoes, q)
	}
	if err := rows.Err(); err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao processar questões.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"questoes": questoes,
		"pagination": PaginationMeta{
			Page:       page,
			PageSize:   pageSize,
			Total:      total,
			TotalPages: calcTotalPages(total, pageSize),
		},
	})
}

// CreateQuestao cadastra uma nova questão comentada (somente ADMIN/INSTRUTOR).
func (h *Handler) CreateQuestao(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	var req questaoRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	sanitized, errMsg := validateQuestaoRequest(req)
	if errMsg != "" {
		writeJSONError(w, http.StatusBadRequest, errMsg)
		return
	}

	var actorID *string
	if claims, ok := auth.ClaimsFromContext(r.Context()); ok && isValidUUID(claims.Subject) {
		actorID = &claims.Subject
	}

	var q QuestaoResponse
	err := h.pool.QueryRow(
		r.Context(),
		`WITH inserted AS (
			INSERT INTO questoes (
				categoria_id, enunciado, enunciado_imagem_url,
				alternativa_a, alternativa_a_imagem_url,
				alternativa_b, alternativa_b_imagem_url,
				alternativa_c, alternativa_c_imagem_url,
				alternativa_d, alternativa_d_imagem_url,
				gabarito, comentario, comentario_imagem_url, referencia, ativa,
				created_by, updated_by, updated_at
			)
			VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17::uuid, $17::uuid, NOW())
			RETURNING id, categoria_id, enunciado, enunciado_imagem_url,
			          alternativa_a, alternativa_a_imagem_url,
			          alternativa_b, alternativa_b_imagem_url,
			          alternativa_c, alternativa_c_imagem_url,
			          alternativa_d, alternativa_d_imagem_url,
			          gabarito, comentario, comentario_imagem_url, referencia, ativa,
			          created_by, updated_by, updated_at, criado_em, atualizado_em
		)
		SELECT i.id::text, i.categoria_id::text, c.licenca, c.materia,
		       i.enunciado, i.enunciado_imagem_url,
		       i.alternativa_a, i.alternativa_a_imagem_url,
		       i.alternativa_b, i.alternativa_b_imagem_url,
		       i.alternativa_c, i.alternativa_c_imagem_url,
		       i.alternativa_d, i.alternativa_d_imagem_url,
		       i.gabarito, i.comentario, i.comentario_imagem_url, i.referencia,
		       i.ativa, i.created_by::text, i.updated_by::text, u.nome, i.updated_at,
		       i.criado_em, i.atualizado_em
		FROM inserted i
		JOIN categorias c ON c.id = i.categoria_id
		LEFT JOIN usuarios u ON u.id = i.updated_by`,
		sanitized.CategoriaID,
		sanitized.Enunciado,
		sanitized.EnunciadoImagemURL,
		sanitized.AlternativaA,
		sanitized.AlternativaAImagemURL,
		sanitized.AlternativaB,
		sanitized.AlternativaBImagemURL,
		sanitized.AlternativaC,
		sanitized.AlternativaCImagemURL,
		sanitized.AlternativaD,
		sanitized.AlternativaDImagemURL,
		sanitized.Gabarito,
		sanitized.Comentario,
		sanitized.ComentarioImagemURL,
		sanitized.Referencia,
		true,
		actorID,
	).Scan(
		&q.ID,
		&q.CategoriaID,
		&q.CategoriaLicenca,
		&q.CategoriaMateria,
		&q.Enunciado,
		&q.EnunciadoImagemURL,
		&q.AlternativaA,
		&q.AlternativaAImagemURL,
		&q.AlternativaB,
		&q.AlternativaBImagemURL,
		&q.AlternativaC,
		&q.AlternativaCImagemURL,
		&q.AlternativaD,
		&q.AlternativaDImagemURL,
		&q.Gabarito,
		&q.Comentario,
		&q.ComentarioImagemURL,
		&q.Referencia,
		&q.Ativa,
		&q.CreatedBy,
		&q.UpdatedBy,
		&q.UpdatedByName,
		&q.UpdatedAt,
		&q.CriadoEm,
		&q.AtualizadoEm,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23503" {
			writeJSONError(w, http.StatusBadRequest, "Categoria informada não encontrada.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao cadastrar questão.")
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"questao": q,
	})
}

// UpdateQuestao atualiza uma questão comentada existente (somente ADMIN/INSTRUTOR).
func (h *Handler) UpdateQuestao(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	if !isValidUUID(id) {
		writeJSONError(w, http.StatusBadRequest, "ID da questão inválido.")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	var req questaoRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	sanitized, errMsg := validateQuestaoRequest(req)
	if errMsg != "" {
		writeJSONError(w, http.StatusBadRequest, errMsg)
		return
	}

	var actorID *string
	if claims, ok := auth.ClaimsFromContext(r.Context()); ok && isValidUUID(claims.Subject) {
		actorID = &claims.Subject
	}

	var q QuestaoResponse
	err := h.pool.QueryRow(
		r.Context(),
		`WITH updated AS (
			UPDATE questoes
			SET categoria_id = $1::uuid,
			    enunciado = $2,
			    enunciado_imagem_url = $3,
			    alternativa_a = $4,
			    alternativa_a_imagem_url = $5,
			    alternativa_b = $6,
			    alternativa_b_imagem_url = $7,
			    alternativa_c = $8,
			    alternativa_c_imagem_url = $9,
			    alternativa_d = $10,
			    alternativa_d_imagem_url = $11,
			    gabarito = $12,
			    comentario = $13,
			    comentario_imagem_url = $14,
			    referencia = $15,
			    ativa = COALESCE($16::boolean, ativa),
			    updated_by = $18::uuid,
			    updated_at = NOW(),
			    atualizado_em = NOW()
			WHERE id = $17::uuid
			RETURNING id, categoria_id, enunciado, enunciado_imagem_url,
			          alternativa_a, alternativa_a_imagem_url,
			          alternativa_b, alternativa_b_imagem_url,
			          alternativa_c, alternativa_c_imagem_url,
			          alternativa_d, alternativa_d_imagem_url,
			          gabarito, comentario, comentario_imagem_url, referencia, ativa,
			          created_by, updated_by, updated_at, criado_em, atualizado_em
		)
		SELECT up.id::text, up.categoria_id::text, c.licenca, c.materia,
		       up.enunciado, up.enunciado_imagem_url,
		       up.alternativa_a, up.alternativa_a_imagem_url,
		       up.alternativa_b, up.alternativa_b_imagem_url,
		       up.alternativa_c, up.alternativa_c_imagem_url,
		       up.alternativa_d, up.alternativa_d_imagem_url,
		       up.gabarito, up.comentario, up.comentario_imagem_url, up.referencia,
		       up.ativa, up.created_by::text, up.updated_by::text, usr.nome, up.updated_at,
		       up.criado_em, up.atualizado_em
		FROM updated up
		JOIN categorias c ON c.id = up.categoria_id
		LEFT JOIN usuarios usr ON usr.id = up.updated_by`,
		sanitized.CategoriaID,
		sanitized.Enunciado,
		sanitized.EnunciadoImagemURL,
		sanitized.AlternativaA,
		sanitized.AlternativaAImagemURL,
		sanitized.AlternativaB,
		sanitized.AlternativaBImagemURL,
		sanitized.AlternativaC,
		sanitized.AlternativaCImagemURL,
		sanitized.AlternativaD,
		sanitized.AlternativaDImagemURL,
		sanitized.Gabarito,
		sanitized.Comentario,
		sanitized.ComentarioImagemURL,
		sanitized.Referencia,
		sanitized.Ativa,
		id,
		actorID,
	).Scan(
		&q.ID,
		&q.CategoriaID,
		&q.CategoriaLicenca,
		&q.CategoriaMateria,
		&q.Enunciado,
		&q.EnunciadoImagemURL,
		&q.AlternativaA,
		&q.AlternativaAImagemURL,
		&q.AlternativaB,
		&q.AlternativaBImagemURL,
		&q.AlternativaC,
		&q.AlternativaCImagemURL,
		&q.AlternativaD,
		&q.AlternativaDImagemURL,
		&q.Gabarito,
		&q.Comentario,
		&q.ComentarioImagemURL,
		&q.Referencia,
		&q.Ativa,
		&q.CreatedBy,
		&q.UpdatedBy,
		&q.UpdatedByName,
		&q.UpdatedAt,
		&q.CriadoEm,
		&q.AtualizadoEm,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSONError(w, http.StatusNotFound, "Questão não encontrada.")
			return
		}
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23503" {
			writeJSONError(w, http.StatusBadRequest, "Categoria informada não encontrada.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao atualizar questão.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"questao": q,
	})
}

// DeleteQuestao realiza exclusão lógica (ativa = false) preservando histórico de simulados (RN-07).
func (h *Handler) DeleteQuestao(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	if !isValidUUID(id) {
		writeJSONError(w, http.StatusBadRequest, "ID da questão inválido.")
		return
	}

	var actorID *string
	if claims, ok := auth.ClaimsFromContext(r.Context()); ok && isValidUUID(claims.Subject) {
		actorID = &claims.Subject
	}

	var deletedID string
	var ativa bool
	var atualizadoEm time.Time
	err := h.pool.QueryRow(
		r.Context(),
		`UPDATE questoes
		 SET ativa = $1, updated_by = $3::uuid, updated_at = NOW(), atualizado_em = NOW()
		 WHERE id = $2::uuid
		 RETURNING id::text, ativa, atualizado_em`,
		false,
		id,
		actorID,
	).Scan(&deletedID, &ativa, &atualizadoEm)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSONError(w, http.StatusNotFound, "Questão não encontrada.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao desativar questão.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"message":       "Questão desativada com sucesso.",
		"id":            deletedID,
		"ativa":         ativa,
		"atualizado_em": atualizadoEm,
	})
}

func validateQuestaoRequest(req questaoRequest) (questaoRequest, string) {
	out := questaoRequest{
		CategoriaID:  strings.TrimSpace(req.CategoriaID),
		Enunciado:    strings.TrimSpace(req.Enunciado),
		AlternativaA: strings.TrimSpace(req.AlternativaA),
		AlternativaB: strings.TrimSpace(req.AlternativaB),
		AlternativaC: strings.TrimSpace(req.AlternativaC),
		AlternativaD: strings.TrimSpace(req.AlternativaD),
		Gabarito:     strings.ToUpper(strings.TrimSpace(req.Gabarito)),
		Comentario:   strings.TrimSpace(req.Comentario),
		Referencia:   strings.TrimSpace(req.Referencia),
		Ativa:        req.Ativa,
	}

	if !isValidUUID(out.CategoriaID) {
		return out, "Selecione uma categoria válida."
	}
	if out.Enunciado == "" {
		return out, "O enunciado da questão é obrigatório."
	}
	if out.AlternativaA == "" || out.AlternativaB == "" || out.AlternativaC == "" || out.AlternativaD == "" {
		return out, "Todas as quatro alternativas (A, B, C e D) são obrigatórias."
	}
	switch out.Gabarito {
	case "A", "B", "C", "D":
	default:
		return out, "O gabarito deve ser A, B, C ou D."
	}
	if out.Comentario == "" {
		return out, "O comentário explicativo do gabarito é obrigatório."
	}
	if utf8.RuneCountInString(out.Referencia) > 160 {
		return out, "A referência deve ter no máximo 160 caracteres."
	}

	var errMsg string
	if out.EnunciadoImagemURL, errMsg = normalizeOptionalImageURL(req.EnunciadoImagemURL, "enunciado"); errMsg != "" {
		return out, errMsg
	}
	if out.AlternativaAImagemURL, errMsg = normalizeOptionalImageURL(req.AlternativaAImagemURL, "alternativa A"); errMsg != "" {
		return out, errMsg
	}
	if out.AlternativaBImagemURL, errMsg = normalizeOptionalImageURL(req.AlternativaBImagemURL, "alternativa B"); errMsg != "" {
		return out, errMsg
	}
	if out.AlternativaCImagemURL, errMsg = normalizeOptionalImageURL(req.AlternativaCImagemURL, "alternativa C"); errMsg != "" {
		return out, errMsg
	}
	if out.AlternativaDImagemURL, errMsg = normalizeOptionalImageURL(req.AlternativaDImagemURL, "alternativa D"); errMsg != "" {
		return out, errMsg
	}
	if out.ComentarioImagemURL, errMsg = normalizeOptionalImageURL(req.ComentarioImagemURL, "comentário"); errMsg != "" {
		return out, errMsg
	}

	return out, ""
}

func normalizeOptionalImageURL(raw *string, fieldLabel string) (*string, string) {
	if raw == nil {
		return nil, ""
	}
	val := strings.TrimSpace(*raw)
	if val == "" {
		return nil, ""
	}
	if !strings.HasPrefix(val, "/uploads/") || !uploadImageURLRegex.MatchString(val) {
		return nil, fmt.Sprintf("URL de imagem inválida para %s. Utilize apenas imagens enviadas pelo upload (/uploads/...).", fieldLabel)
	}
	return &val, ""
}

func isValidUUID(value string) bool {
	return uuidRegex.MatchString(value)
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeJSONError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
