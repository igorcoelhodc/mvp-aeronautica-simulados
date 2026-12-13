package auth

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/mail"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"aeronautica-simulados/backend/internal/observability"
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

type OnboardingState struct {
	NovidadeVista string   `json:"novidade_vista"`
	ToursVistos   []string `json:"tours_vistos"`
}

type OnboardingStateInput struct {
	NovidadeVista *string   `json:"novidade_vista"`
	ToursVistos   *[]string `json:"tours_vistos"`
}

type UserResponse struct {
	ID               string          `json:"id"`
	Nome             string          `json:"nome"`
	Email            string          `json:"email"`
	Perfil           string          `json:"perfil"`
	Ativo            bool            `json:"ativo"`
	TemaPreferido    string          `json:"tema_preferido"`
	OnboardingEstado OnboardingState `json:"onboarding_estado"`
	CriadoEm         time.Time       `json:"criado_em"`
}

const (
	currentTermsVersion = "2026-12"
	DefaultTheme        = "padrao"
	maxNovidadeVistaLen = 32
	maxToursVistosCount = 20
)

var (
	novidadeVistaRegex = regexp.MustCompile(`^[a-zA-Z0-9._-]{1,32}$`)
	tourSlugRegex      = regexp.MustCompile(`^[a-zA-Z0-9_]{1,48}$`)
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

// ValidateOnboardingInput valida estritamente os campos opcionais de onboarding_estado.
func ValidateOnboardingInput(in *OnboardingStateInput) (*string, []string, bool, error) {
	if in == nil {
		return nil, nil, false, nil
	}
	if in.NovidadeVista == nil && in.ToursVistos == nil {
		return nil, nil, false, errors.New("Informe ao menos um campo em onboarding_estado.")
	}

	var novidadePtr *string
	if in.NovidadeVista != nil {
		nv := strings.TrimSpace(*in.NovidadeVista)
		if len(nv) > maxNovidadeVistaLen || (nv != "" && !novidadeVistaRegex.MatchString(nv)) {
			return nil, nil, false, errors.New("Versão de novidade inválida.")
		}
		novidadePtr = &nv
	}

	tours := make([]string, 0)
	if in.ToursVistos != nil {
		if len(*in.ToursVistos) > maxToursVistosCount {
			return nil, nil, false, errors.New("Quantidade de tours vistos excede o limite permitido.")
		}
		seen := make(map[string]struct{}, len(*in.ToursVistos))
		for _, raw := range *in.ToursVistos {
			slug := strings.TrimSpace(raw)
			if !tourSlugRegex.MatchString(slug) {
				return nil, nil, false, errors.New("Identificador de tour inválido.")
			}
			if _, exists := seen[slug]; exists {
				continue
			}
			seen[slug] = struct{}{}
			tours = append(tours, slug)
		}
	}

	return novidadePtr, tours, true, nil
}

func parseOnboardingState(rawJSON string) OnboardingState {
	out := OnboardingState{
		NovidadeVista: "",
		ToursVistos:   make([]string, 0),
	}
	trimmed := strings.TrimSpace(rawJSON)
	if trimmed == "" || trimmed == "{}" {
		return out
	}

	var parsed struct {
		NovidadeVista string   `json:"novidade_vista"`
		ToursVistos   []string `json:"tours_vistos"`
	}
	if err := json.Unmarshal([]byte(trimmed), &parsed); err != nil {
		return out
	}

	if len(parsed.NovidadeVista) <= maxNovidadeVistaLen &&
		(parsed.NovidadeVista == "" || novidadeVistaRegex.MatchString(parsed.NovidadeVista)) {
		out.NovidadeVista = parsed.NovidadeVista
	}

	for _, slug := range parsed.ToursVistos {
		if len(out.ToursVistos) >= maxToursVistosCount {
			break
		}
		if tourSlugRegex.MatchString(slug) {
			out.ToursVistos = append(out.ToursVistos, slug)
		}
	}
	return out
}

type preferenciasRequest struct {
	TemaPreferido    *string               `json:"tema_preferido"`
	OnboardingEstado *OnboardingStateInput `json:"onboarding_estado"`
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
	user.TemaPreferido = DefaultTheme
	user.OnboardingEstado = parseOnboardingState("{}")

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
			observability.LogSecurityEvent(r, "rate_limit_exceeded",
				slog.String("limit_key", "ip_email_pair"),
				slog.String("email_masked", observability.MaskEmail(email)),
			)
			ratelimit.WriteTooManyRequests(w, retryAfter)
			return
		}
	}

	var user UserResponse
	var senhaHash string
	var rawOnboarding string
	var tokenVersion int
	err := h.pool.QueryRow(
		r.Context(),
		`SELECT id::text, nome, email, senha_hash, perfil, ativo,
		        COALESCE(tema_preferido, 'padrao'),
		        COALESCE(onboarding_estado, '{}'::jsonb)::text,
		        token_version, criado_em
		 FROM usuarios
		 WHERE email = $1`,
		email,
	).Scan(
		&user.ID,
		&user.Nome,
		&user.Email,
		&senhaHash,
		&user.Perfil,
		&user.Ativo,
		&user.TemaPreferido,
		&rawOnboarding,
		&tokenVersion,
		&user.CriadoEm,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			// Tempo constante: executa verificação Argon2id contra hash dummy pelo mesmo semáforo
			if _, verErr := VerifyPasswordCtx(r.Context(), req.Senha, DummyPasswordHash()); errors.Is(verErr, ErrArgonBusy) {
				writeJSONError(w, http.StatusServiceUnavailable, "Servidor temporariamente sobrecarregado. Tente novamente em alguns segundos.")
				return
			}
			observability.LogSecurityEvent(r, "auth_login_failed",
				slog.String("email_masked", observability.MaskEmail(email)),
				slog.String("reason", "invalid_credentials"),
			)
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
		observability.LogSecurityEvent(r, "auth_login_failed",
			slog.String("email_masked", observability.MaskEmail(email)),
			slog.String("reason", "invalid_credentials"),
		)
		writeJSONError(w, http.StatusUnauthorized, "E-mail ou senha inválidos.")
		return
	}
	if !valid {
		observability.LogSecurityEvent(r, "auth_login_failed",
			slog.String("email_masked", observability.MaskEmail(email)),
			slog.String("reason", "invalid_credentials"),
		)
		writeJSONError(w, http.StatusUnauthorized, "E-mail ou senha inválidos.")
		return
	}

	if !user.Ativo {
		observability.LogSecurityEvent(r, "auth_login_failed",
			slog.String("email_masked", observability.MaskEmail(email)),
			slog.String("reason", "account_inactive"),
		)
		writeJSONErrorWithCode(w, http.StatusForbidden, AccountDisabledMessage, "ACCOUNT_DISABLED")
		return
	}

	user.OnboardingEstado = parseOnboardingState(rawOnboarding)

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
	var rawOnboarding string
	err := h.pool.QueryRow(
		r.Context(),
		`SELECT id::text, nome, email, perfil, ativo,
		        COALESCE(tema_preferido, 'padrao'),
		        COALESCE(onboarding_estado, '{}'::jsonb)::text,
		        criado_em
		 FROM usuarios
		 WHERE id = $1::uuid`,
		claims.Subject,
	).Scan(
		&user.ID,
		&user.Nome,
		&user.Email,
		&user.Perfil,
		&user.Ativo,
		&user.TemaPreferido,
		&rawOnboarding,
		&user.CriadoEm,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSONError(w, http.StatusUnauthorized, "Usuário não encontrado.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao consultar usuário autenticado.")
		return
	}

	user.OnboardingEstado = parseOnboardingState(rawOnboarding)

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

// UpdatePreferencias atualiza tema_preferido e/ou onboarding_estado do usuário autenticado de forma atômica.
func (h *Handler) UpdatePreferencias(w http.ResponseWriter, r *http.Request) {
	claims, ok := ClaimsFromContext(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	var req preferenciasRequest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}
	if err := dec.Decode(&struct{}{}); err != io.EOF {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	if req.TemaPreferido == nil && req.OnboardingEstado == nil {
		writeJSONError(w, http.StatusBadRequest, "Informe ao menos uma preferência para atualizar.")
		return
	}

	var temaPtr *string
	if req.TemaPreferido != nil {
		tema := strings.TrimSpace(*req.TemaPreferido)
		if !IsValidTheme(tema) {
			writeJSONError(w, http.StatusBadRequest, "Tema inválido.")
			return
		}
		temaPtr = &tema
	}

	novidadePtr, toursVistos, hasOnboarding, err := ValidateOnboardingInput(req.OnboardingEstado)
	if err != nil {
		writeJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	if toursVistos == nil {
		toursVistos = []string{}
	}

	var updatedTheme string
	var rawUpdatedOnboarding string
	err = h.pool.QueryRow(
		r.Context(),
		`UPDATE public.usuarios
		 SET tema_preferido = COALESCE($1, tema_preferido),
		     onboarding_estado = CASE
		         WHEN $2::boolean = FALSE THEN COALESCE(onboarding_estado, '{}'::jsonb)
		         ELSE jsonb_build_object(
		             'novidade_vista',
		             COALESCE($3::text, onboarding_estado->>'novidade_vista', ''),
		             'tours_vistos',
		             COALESCE(
		                 (
		                     SELECT jsonb_agg(elem ORDER BY elem)
		                     FROM (
		                         SELECT DISTINCT elem
		                         FROM (
		                             SELECT jsonb_array_elements_text(
		                                 CASE
		                                     WHEN jsonb_typeof(onboarding_estado->'tours_vistos') = 'array'
		                                         THEN onboarding_estado->'tours_vistos'
		                                     ELSE '[]'::jsonb
		                                 END
		                             ) AS elem
		                             UNION ALL
		                             SELECT UNNEST($4::text[]) AS elem
		                         ) combined
		                         WHERE elem <> ''
		                         LIMIT 20
		                     ) deduped
		                 ),
		                 '[]'::jsonb
		             )
		         )
		     END
		 WHERE id = $5::uuid
		 RETURNING COALESCE(tema_preferido, 'padrao'), COALESCE(onboarding_estado, '{}'::jsonb)::text`,
		temaPtr,
		hasOnboarding,
		novidadePtr,
		toursVistos,
		claims.Subject,
	).Scan(&updatedTheme, &rawUpdatedOnboarding)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSONError(w, http.StatusUnauthorized, "Usuário não encontrado.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao salvar preferências da conta.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"tema_preferido":    updatedTheme,
		"onboarding_estado": parseOnboardingState(rawUpdatedOnboarding),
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
