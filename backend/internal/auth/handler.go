package auth

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/mail"
	"strings"
	"time"
	"unicode/utf8"

	"aeronautica-simulados/backend/internal/ratelimit"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Handler struct {
	pool                   *pgxpool.Pool
	tokens                 *TokenManager
	cookieSecure           bool
	trustCloudflareHeaders bool
	loginPairLimiter       *ratelimit.Limiter
}

func NewHandler(
	pool *pgxpool.Pool,
	tokens *TokenManager,
	cookieSecure bool,
	trustCloudflareHeaders bool,
	loginPairLimiter *ratelimit.Limiter,
) *Handler {
	return &Handler{
		pool:                   pool,
		tokens:                 tokens,
		cookieSecure:           cookieSecure,
		trustCloudflareHeaders: trustCloudflareHeaders,
		loginPairLimiter:       loginPairLimiter,
	}
}

type UserResponse struct {
	ID            string    `json:"id"`
	Nome          string    `json:"nome"`
	Email         string    `json:"email"`
	Perfil        string    `json:"perfil"`
	Ativo         bool      `json:"ativo"`
	TemaPreferido string    `json:"tema_preferido"`
	CriadoEm      time.Time `json:"criado_em"`
}

const (
	currentTermsVersion = "2026-12"
	DefaultTheme        = "padrao"
)

// IsValidTheme valida estritamente o slug de tema contra a allowlist fechada.
func IsValidTheme(slug string) bool {
	switch slug {
	case "padrao", "radar", "noturna", "fumaca", "patrouille":
		return true
	default:
		return false
	}
}

type preferenciasRequest struct {
	TemaPreferido string `json:"tema_preferido"`
}

type registerRequest struct {
	Nome          string `json:"nome"`
	Email         string `json:"email"`
	Senha         string `json:"senha"`
	TermosAceitos bool   `json:"termos_aceitos"`
}

type loginRequest struct {
	Email string `json:"email"`
	Senha string `json:"senha"`
}

type alterarSenhaRequest struct {
	SenhaAtual string `json:"senha_atual"`
	NovaSenha  string `json:"nova_senha"`
}

// Register cria uma nova conta de ALUNO com ativo = FALSE (aguardando liberação manual do admin).
func (h *Handler) Register(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	var req registerRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	nome := strings.TrimSpace(req.Nome)
	email := strings.ToLower(strings.TrimSpace(req.Email))

	if utf8.RuneCountInString(nome) < 2 || utf8.RuneCountInString(nome) > 120 {
		writeJSONError(w, http.StatusBadRequest, "Informe um nome válido (entre 2 e 120 caracteres).")
		return
	}

	if !isValidEmail(email) || len(email) > 160 {
		writeJSONError(w, http.StatusBadRequest, "Informe um e-mail válido.")
		return
	}

	if utf8.RuneCountInString(req.Senha) < 8 {
		writeJSONError(w, http.StatusBadRequest, "A senha deve ter pelo menos 8 caracteres.")
		return
	}

	if !req.TermosAceitos {
		writeJSONError(w, http.StatusBadRequest, "Você precisa aceitar os Termos de Uso e a Política de Privacidade para criar sua conta.")
		return
	}

	senhaHash, err := HashPasswordCtx(r.Context(), req.Senha)
	if err != nil {
		if errors.Is(err, ErrArgonBusy) {
			writeJSONError(w, http.StatusServiceUnavailable, "Servidor temporariamente sobrecarregado. Tente novamente em alguns segundos.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao processar credenciais.")
		return
	}

	var user UserResponse
	err = h.pool.QueryRow(
		r.Context(),
		`INSERT INTO usuarios (nome, email, senha_hash, perfil, ativo, termos_aceitos_em, termos_versao)
		 VALUES ($1, $2, $3, $4, $5, NOW(), $6)
		 RETURNING id::text, nome, email, perfil, ativo, criado_em`,
		nome,
		email,
		senhaHash,
		"ALUNO",
		false,
		currentTermsVersion,
	).Scan(&user.ID, &user.Nome, &user.Email, &user.Perfil, &user.Ativo, &user.CriadoEm)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			writeJSONError(w, http.StatusConflict, "Este e-mail já está cadastrado.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao criar conta.")
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"usuario":              user,
		"aguardando_aprovacao": true,
		"message":              "Cadastro realizado com sucesso! Sua conta está aguardando liberação do instrutor para acessar os simulados.",
	})
}

func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	var req loginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	email := strings.ToLower(strings.TrimSpace(req.Email))
	if email == "" || req.Senha == "" {
		writeJSONError(w, http.StatusBadRequest, "Informe e-mail e senha.")
		return
	}

	// Proteção adicional por par IP + e-mail contra força bruta direcionada
	if h.loginPairLimiter != nil {
		clientIP := ratelimit.ResolveClientIP(r, h.trustCloudflareHeaders)
		if allowed, retryAfter := h.loginPairLimiter.Allow(clientIP + "|" + email); !allowed {
			ratelimit.WriteTooManyRequests(w, retryAfter)
			return
		}
	}

	var user UserResponse
	var senhaHash string
	var tokenVersion int
	err := h.pool.QueryRow(
		r.Context(),
		`SELECT id::text, nome, email, senha_hash, perfil, ativo, COALESCE(tema_preferido, 'padrao'), token_version, criado_em
		 FROM usuarios
		 WHERE email = $1`,
		email,
	).Scan(&user.ID, &user.Nome, &user.Email, &senhaHash, &user.Perfil, &user.Ativo, &user.TemaPreferido, &tokenVersion, &user.CriadoEm)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			// Tempo constante: executa verificação Argon2id contra hash dummy pelo mesmo semáforo
			if _, verErr := VerifyPasswordCtx(r.Context(), req.Senha, DummyPasswordHash()); errors.Is(verErr, ErrArgonBusy) {
				writeJSONError(w, http.StatusServiceUnavailable, "Servidor temporariamente sobrecarregado. Tente novamente em alguns segundos.")
				return
			}
			writeJSONError(w, http.StatusUnauthorized, "E-mail ou senha inválidos.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao autenticar usuário.")
		return
	}

	valid, err := VerifyPasswordCtx(r.Context(), req.Senha, senhaHash)
	if err != nil {
		if errors.Is(err, ErrArgonBusy) {
			writeJSONError(w, http.StatusServiceUnavailable, "Servidor temporariamente sobrecarregado. Tente novamente em alguns segundos.")
			return
		}
		writeJSONError(w, http.StatusUnauthorized, "E-mail ou senha inválidos.")
		return
	}
	if !valid {
		writeJSONError(w, http.StatusUnauthorized, "E-mail ou senha inválidos.")
		return
	}

	if !user.Ativo {
		writeJSONErrorWithCode(w, http.StatusForbidden, AccountDisabledMessage, "ACCOUNT_DISABLED")
		return
	}

	token, err := h.tokens.Generate(user.ID, user.Email, user.Perfil, tokenVersion)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao gerar sessão de acesso.")
		return
	}

	SetSessionCookie(w, token, int(h.tokens.ExpiresIn().Seconds()), h.cookieSecure)

	writeJSON(w, http.StatusOK, map[string]any{
		"usuario": user,
	})
}

func (h *Handler) Logout(w http.ResponseWriter, r *http.Request) {
	ClearSessionCookie(w, h.cookieSecure)
	writeJSON(w, http.StatusOK, map[string]string{
		"message": "Sessão encerrada com sucesso.",
	})
}

func (h *Handler) Me(w http.ResponseWriter, r *http.Request) {
	claims, ok := ClaimsFromContext(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	var user UserResponse
	err := h.pool.QueryRow(
		r.Context(),
		`SELECT id::text, nome, email, perfil, ativo, COALESCE(tema_preferido, 'padrao'), criado_em
		 FROM usuarios
		 WHERE id = $1::uuid`,
		claims.Subject,
	).Scan(&user.ID, &user.Nome, &user.Email, &user.Perfil, &user.Ativo, &user.TemaPreferido, &user.CriadoEm)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSONError(w, http.StatusUnauthorized, "Usuário não encontrado.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao consultar usuário autenticado.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"usuario": user,
	})
}

// AlterarSenha permite ao próprio ALUNO autenticado alterar sua senha validando a senha atual,
// incrementa token_version para revogar sessões antigas e reemite o cookie da sessão atual.
func (h *Handler) AlterarSenha(w http.ResponseWriter, r *http.Request) {
	claims, ok := ClaimsFromContext(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	if claims.Perfil == "ADMIN" {
		writeJSONError(w, http.StatusForbidden, "Alteração de senha para administradores ainda não está habilitada.")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	var req alterarSenhaRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	if req.SenhaAtual == "" {
		writeJSONError(w, http.StatusBadRequest, "Informe sua senha atual.")
		return
	}

	if utf8.RuneCountInString(req.NovaSenha) < 8 {
		writeJSONError(w, http.StatusBadRequest, "A nova senha deve ter pelo menos 8 caracteres.")
		return
	}

	if req.NovaSenha == req.SenhaAtual {
		writeJSONError(w, http.StatusBadRequest, "A nova senha deve ser diferente da senha atual.")
		return
	}

	var senhaHash, perfil, email string
	err := h.pool.QueryRow(
		r.Context(),
		`SELECT senha_hash, perfil, email
		 FROM usuarios
		 WHERE id = $1::uuid`,
		claims.Subject,
	).Scan(&senhaHash, &perfil, &email)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSONError(w, http.StatusUnauthorized, "Usuário não encontrado.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao consultar credenciais.")
		return
	}

	if perfil == "ADMIN" {
		writeJSONError(w, http.StatusForbidden, "Alteração de senha para administradores ainda não está habilitada.")
		return
	}

	valid, err := VerifyPasswordCtx(r.Context(), req.SenhaAtual, senhaHash)
	if err != nil {
		if errors.Is(err, ErrArgonBusy) {
			writeJSONError(w, http.StatusServiceUnavailable, "Servidor temporariamente sobrecarregado. Tente novamente em alguns segundos.")
			return
		}
		writeJSONError(w, http.StatusUnauthorized, "Senha atual incorreta.")
		return
	}
	if !valid {
		writeJSONError(w, http.StatusUnauthorized, "Senha atual incorreta.")
		return
	}

	novoHash, err := HashPasswordCtx(r.Context(), req.NovaSenha)
	if err != nil {
		if errors.Is(err, ErrArgonBusy) {
			writeJSONError(w, http.StatusServiceUnavailable, "Servidor temporariamente sobrecarregado. Tente novamente em alguns segundos.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao processar nova senha.")
		return
	}

	var novaVersao int
	if err := h.pool.QueryRow(
		r.Context(),
		`UPDATE usuarios
		 SET senha_hash = $1,
		     token_version = token_version + 1
		 WHERE id = $2::uuid
		 RETURNING token_version`,
		novoHash,
		claims.Subject,
	).Scan(&novaVersao); err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao atualizar senha.")
		return
	}

	// Reemite o cookie HttpOnly para manter a sessão atual ativa após revogar sessões antigas
	if newToken, err := h.tokens.Generate(claims.Subject, email, perfil, novaVersao); err == nil {
		SetSessionCookie(w, newToken, int(h.tokens.ExpiresIn().Seconds()), h.cookieSecure)
	}

	writeJSON(w, http.StatusOK, map[string]string{
		"message": "Senha alterada com sucesso!",
	})
}

// UpdatePreferencias atualiza preferências visuais do usuário autenticado (qualquer perfil).
func (h *Handler) UpdatePreferencias(w http.ResponseWriter, r *http.Request) {
	claims, ok := ClaimsFromContext(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	var req preferenciasRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	tema := strings.TrimSpace(req.TemaPreferido)
	if !IsValidTheme(tema) {
		writeJSONError(w, http.StatusBadRequest, "Tema inválido.")
		return
	}

	var updatedTheme string
	err := h.pool.QueryRow(
		r.Context(),
		`UPDATE usuarios
		 SET tema_preferido = $1
		 WHERE id = $2::uuid
		 RETURNING tema_preferido`,
		tema,
		claims.Subject,
	).Scan(&updatedTheme)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSONError(w, http.StatusUnauthorized, "Usuário não encontrado.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao salvar preferência de tema.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{
		"tema_preferido": updatedTheme,
	})
}

func isValidEmail(email string) bool {
	if email == "" {
		return false
	}
	parsed, err := mail.ParseAddress(email)
	if err != nil || parsed.Address != email {
		return false
	}
	parts := strings.Split(email, "@")
	return len(parts) == 2 && parts[0] != "" && strings.Contains(parts[1], ".")
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
