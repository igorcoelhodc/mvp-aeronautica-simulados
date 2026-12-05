package curadoria

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"aeronautica-simulados/backend/internal/auth"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type AlunoResponse struct {
	ID                   string    `json:"id"`
	Nome                 string    `json:"nome"`
	Email                string    `json:"email"`
	Perfil               string    `json:"perfil"`
	Ativo                bool      `json:"ativo"`
	CriadoEm             time.Time `json:"criado_em"`
	TotalSimulados       int       `json:"total_simulados"`
	SimuladosFinalizados int       `json:"simulados_finalizados"`
}

type resetSenhaRequest struct {
	NovaSenha string `json:"nova_senha"`
}

type updateStatusAlunoRequest struct {
	Ativo *bool `json:"ativo"`
}

type createInstrutorRequest struct {
	Nome  string `json:"nome"`
	Email string `json:"email"`
	Senha string `json:"senha"`
}

type updatePerfilRequest struct {
	Perfil string `json:"perfil"`
}

// ListAlunos lista usuários paginados com perfil ALUNO e INSTRUTOR (filtros opcionais ?perfil=, ?ativo=, ?q=, ?page=, ?page_size=).
func (h *Handler) ListAlunos(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	page, pageSize, offset, errMsg := parsePagination(query.Get("page"), query.Get("page_size"))
	if errMsg != "" {
		writeJSONError(w, http.StatusBadRequest, errMsg)
		return
	}

	busca := strings.TrimSpace(query.Get("q"))
	ativoRaw := strings.TrimSpace(query.Get("ativo"))
	perfilRaw := strings.ToUpper(strings.TrimSpace(query.Get("perfil")))

	var args []any
	var conditions []string

	switch perfilRaw {
	case "":
		conditions = append(conditions, "u.perfil IN ('ALUNO', 'INSTRUTOR')")
	case "ALUNO", "INSTRUTOR":
		args = append(args, perfilRaw)
		conditions = append(conditions, fmt.Sprintf("u.perfil = $%d", len(args)))
	default:
		writeJSONError(w, http.StatusBadRequest, "Parâmetro perfil deve ser ALUNO ou INSTRUTOR.")
		return
	}

	if ativoRaw != "" {
		ativoVal, err := strconv.ParseBool(ativoRaw)
		if err != nil {
			writeJSONError(w, http.StatusBadRequest, "Parâmetro ativo deve ser true ou false.")
			return
		}
		args = append(args, ativoVal)
		conditions = append(conditions, fmt.Sprintf("u.ativo = $%d", len(args)))
	}

	if busca != "" {
		args = append(args, "%"+busca+"%")
		conditions = append(conditions, fmt.Sprintf("(u.nome ILIKE $%d OR u.email ILIKE $%d)", len(args), len(args)))
	}

	whereClause := " WHERE " + strings.Join(conditions, " AND ")

	var total int
	countQuery := "SELECT COUNT(*)::int FROM usuarios u" + whereClause
	if err := h.pool.QueryRow(r.Context(), countQuery, args...).Scan(&total); err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao contar usuários.")
		return
	}

	args = append(args, pageSize, offset)
	sqlQuery := `
		SELECT u.id::text, u.nome, u.email, u.perfil, u.ativo, u.criado_em,
		       COUNT(s.id)::int AS total_simulados,
		       COUNT(CASE WHEN s.status = 'FINALIZADO' THEN 1 END)::int AS simulados_finalizados
		FROM usuarios u
		LEFT JOIN simulados s ON s.usuario_id = u.id` + whereClause + `
		GROUP BY u.id, u.nome, u.email, u.perfil, u.ativo, u.criado_em
		ORDER BY u.criado_em DESC, u.nome ASC, u.id DESC` +
		fmt.Sprintf(" LIMIT $%d OFFSET $%d", len(args)-1, len(args))

	rows, err := h.pool.Query(r.Context(), sqlQuery, args...)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao listar alunos.")
		return
	}
	defer rows.Close()

	alunos := make([]AlunoResponse, 0)
	for rows.Next() {
		var a AlunoResponse
		if err := rows.Scan(
			&a.ID,
			&a.Nome,
			&a.Email,
			&a.Perfil,
			&a.Ativo,
			&a.CriadoEm,
			&a.TotalSimulados,
			&a.SimuladosFinalizados,
		); err != nil {
			writeJSONError(w, http.StatusInternalServerError, "Erro ao ler dados dos alunos.")
			return
		}
		alunos = append(alunos, a)
	}
	if err := rows.Err(); err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao processar lista de alunos.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"alunos": alunos,
		"pagination": PaginationMeta{
			Page:       page,
			PageSize:   pageSize,
			Total:      total,
			TotalPages: calcTotalPages(total, pageSize),
		},
	})
}

// UpdateStatusAluno habilita ou desabilita o acesso de um ALUNO (somente ADMIN; bloqueia alteração de ADMIN).
func (h *Handler) UpdateStatusAluno(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	if !isValidUUID(id) {
		writeJSONError(w, http.StatusBadRequest, "ID do aluno inválido.")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	var req updateStatusAlunoRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	if req.Ativo == nil {
		writeJSONError(w, http.StatusBadRequest, "Informe o campo booleano 'ativo' (true ou false).")
		return
	}

	var perfil string
	err := h.pool.QueryRow(
		r.Context(),
		`SELECT perfil FROM usuarios WHERE id = $1::uuid`,
		id,
	).Scan(&perfil)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSONError(w, http.StatusNotFound, "Usuário não encontrado.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao consultar usuário.")
		return
	}

	if perfil == "ADMIN" {
		writeJSONError(w, http.StatusForbidden, "Não é permitido alterar o status de um administrador por esta rota.")
		return
	}

	var updatedID string
	var updatedAtivo bool
	if *req.Ativo {
		err = h.pool.QueryRow(
			r.Context(),
			`UPDATE usuarios
			 SET ativo = $1
			 WHERE id = $2::uuid AND perfil <> 'ADMIN'
			 RETURNING id::text, ativo`,
			true,
			id,
		).Scan(&updatedID, &updatedAtivo)
	} else {
		err = h.pool.QueryRow(
			r.Context(),
			`UPDATE usuarios
			 SET ativo = $1,
			     token_version = token_version + 1
			 WHERE id = $2::uuid AND perfil <> 'ADMIN'
			 RETURNING id::text, ativo`,
			false,
			id,
		).Scan(&updatedID, &updatedAtivo)
	}
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSONError(w, http.StatusNotFound, "Aluno não encontrado.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao atualizar status do aluno.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"id":    updatedID,
		"ativo": updatedAtivo,
	})
}

// ResetSenhaAluno redefine a senha de um usuário com perfil ALUNO usando Argon2id (somente ADMIN).
func (h *Handler) ResetSenhaAluno(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	if !isValidUUID(id) {
		writeJSONError(w, http.StatusBadRequest, "ID do aluno inválido.")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	var req resetSenhaRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	if utf8.RuneCountInString(req.NovaSenha) < 8 {
		writeJSONError(w, http.StatusBadRequest, "A nova senha deve ter pelo menos 8 caracteres.")
		return
	}

	var perfil string
	err := h.pool.QueryRow(
		r.Context(),
		`SELECT perfil
		 FROM usuarios
		 WHERE id = $1::uuid`,
		id,
	).Scan(&perfil)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSONError(w, http.StatusNotFound, "Usuário não encontrado.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao consultar usuário.")
		return
	}

	if perfil == "ADMIN" {
		writeJSONError(w, http.StatusForbidden, "Não é permitido redefinir a senha de um administrador por esta rota.")
		return
	}

	novoHash, err := auth.HashPasswordCtx(r.Context(), req.NovaSenha)
	if err != nil {
		if errors.Is(err, auth.ErrArgonBusy) {
			writeJSONError(w, http.StatusServiceUnavailable, "Servidor temporariamente sobrecarregado. Tente novamente em alguns segundos.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao processar nova senha.")
		return
	}

	tag, err := h.pool.Exec(
		r.Context(),
		`UPDATE usuarios
		 SET senha_hash = $1,
		     token_version = token_version + 1
		 WHERE id = $2::uuid AND perfil <> 'ADMIN'`,
		novoHash,
		id,
	)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao atualizar senha do usuário.")
		return
	}
	if tag.RowsAffected() == 0 {
		writeJSONError(w, http.StatusNotFound, "Usuário não encontrado.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{
		"message": "Senha do usuário atualizada com sucesso.",
	})
}

func validateCreateInstrutorRequest(req createInstrutorRequest) (nome, email, errMsg string) {
	nome = strings.TrimSpace(req.Nome)
	email = strings.ToLower(strings.TrimSpace(req.Email))

	if utf8.RuneCountInString(nome) < 3 {
		return "", "", "O nome do instrutor deve ter pelo menos 3 caracteres."
	}
	if email == "" || !strings.Contains(email, "@") || len(email) > 160 {
		return "", "", "Informe um e-mail válido."
	}
	if utf8.RuneCountInString(req.Senha) < 8 {
		return "", "", "A senha deve ter pelo menos 8 caracteres."
	}
	return nome, email, ""
}

// CreateInstrutor cria um usuário com perfil INSTRUTOR já ativo (somente ADMIN).
func (h *Handler) CreateInstrutor(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	var req createInstrutorRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	nome, email, errMsg := validateCreateInstrutorRequest(req)
	if errMsg != "" {
		writeJSONError(w, http.StatusBadRequest, errMsg)
		return
	}

	senhaHash, err := auth.HashPasswordCtx(r.Context(), req.Senha)
	if err != nil {
		if errors.Is(err, auth.ErrArgonBusy) {
			writeJSONError(w, http.StatusServiceUnavailable, "Servidor temporariamente sobrecarregado. Tente novamente em alguns segundos.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao processar credenciais.")
		return
	}

	var u AlunoResponse
	err = h.pool.QueryRow(
		r.Context(),
		`INSERT INTO usuarios (nome, email, senha_hash, perfil, ativo, termos_aceitos_em, termos_versao)
		 VALUES ($1, $2, $3, 'INSTRUTOR', TRUE, NOW(), 'admin-provisioned')
		 RETURNING id::text, nome, email, perfil, ativo, criado_em`,
		nome,
		email,
		senhaHash,
	).Scan(&u.ID, &u.Nome, &u.Email, &u.Perfil, &u.Ativo, &u.CriadoEm)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			writeJSONError(w, http.StatusConflict, "Já existe um usuário cadastrado com este e-mail.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao criar instrutor.")
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"usuario": u,
	})
}

func validatePerfilChange(actorID, targetID, currentPerfil, nextPerfil string) (status int, errMsg string) {
	if actorID == targetID {
		return http.StatusForbidden, "Não é permitido alterar o perfil da própria sessão."
	}
	if currentPerfil == "ADMIN" {
		return http.StatusForbidden, "Não é permitido alterar o perfil de uma conta ADMIN."
	}
	if nextPerfil != "ALUNO" && nextPerfil != "INSTRUTOR" {
		return http.StatusBadRequest, "Perfil deve ser ALUNO ou INSTRUTOR."
	}
	return 0, ""
}

// UpdatePerfilUsuario alterna o perfil de um usuário entre ALUNO e INSTRUTOR (somente ADMIN; bloqueia ADMIN e a própria sessão).
func (h *Handler) UpdatePerfilUsuario(w http.ResponseWriter, r *http.Request) {
	claims, ok := auth.ClaimsFromContext(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	id := strings.TrimSpace(chi.URLParam(r, "id"))
	if !isValidUUID(id) {
		writeJSONError(w, http.StatusBadRequest, "ID do usuário inválido.")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	var req updatePerfilRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	nextPerfil := strings.ToUpper(strings.TrimSpace(req.Perfil))
	if nextPerfil != "ALUNO" && nextPerfil != "INSTRUTOR" {
		writeJSONError(w, http.StatusBadRequest, "Perfil deve ser ALUNO ou INSTRUTOR.")
		return
	}

	if claims.Subject == id {
		writeJSONError(w, http.StatusForbidden, "Não é permitido alterar o perfil da própria sessão.")
		return
	}

	var currentPerfil string
	err := h.pool.QueryRow(r.Context(), `SELECT perfil FROM usuarios WHERE id = $1::uuid`, id).Scan(&currentPerfil)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSONError(w, http.StatusNotFound, "Usuário não encontrado.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao consultar usuário.")
		return
	}

	if status, errMsg := validatePerfilChange(claims.Subject, id, currentPerfil, nextPerfil); errMsg != "" {
		writeJSONError(w, status, errMsg)
		return
	}

	var updatedID, updatedPerfil string
	err = h.pool.QueryRow(
		r.Context(),
		`UPDATE usuarios
		 SET perfil = $1,
		     token_version = token_version + 1
		 WHERE id = $2::uuid AND perfil <> 'ADMIN'
		 RETURNING id::text, perfil`,
		nextPerfil,
		id,
	).Scan(&updatedID, &updatedPerfil)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao atualizar perfil do usuário.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"id":     updatedID,
		"perfil": updatedPerfil,
	})
}
