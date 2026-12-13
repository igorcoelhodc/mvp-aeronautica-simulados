package auth

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"aeronautica-simulados/backend/internal/observability"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type contextKey string

const claimsContextKey contextKey = "auth_claims"

const AccountDisabledMessage = "Conta desabilitada. Entre em contato com o instrutor."

func ClaimsFromContext(ctx context.Context) (*Claims, bool) {
	claims, ok := ctx.Value(claimsContextKey).(*Claims)
	return claims, ok && claims != nil
}

// RequireAuth extrai o JWT exclusivamente do cookie HttpOnly, valida assinatura e consulta
// ativo, perfil e token_version no PostgreSQL para revogação imediata e autoridade do banco.
func RequireAuth(tokens *TokenManager, pool *pgxpool.Pool, cookieSecure bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			rawToken := ExtractTokenFromCookie(r)
			if rawToken == "" {
				writeJSONError(w, http.StatusUnauthorized, "Sessão não autenticada.")
				return
			}

			claims, err := tokens.Parse(rawToken)
			if err != nil {
				ClearSessionCookie(w, cookieSecure)
				writeJSONError(w, http.StatusUnauthorized, "Sessão inválida ou expirada.")
				return
			}

			var ativo bool
			var dbPerfil string
			var dbTokenVersion int
			err = pool.QueryRow(
				r.Context(),
				`SELECT ativo, perfil, token_version FROM usuarios WHERE id = $1::uuid`,
				claims.Subject,
			).Scan(&ativo, &dbPerfil, &dbTokenVersion)
			if err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					ClearSessionCookie(w, cookieSecure)
					writeJSONError(w, http.StatusUnauthorized, "Sessão inválida ou usuário não encontrado.")
					return
				}
				writeJSONError(w, http.StatusInternalServerError, "Erro ao validar status da conta.")
				return
			}

			if !ativo {
				ClearSessionCookie(w, cookieSecure)
				writeJSONErrorWithCode(w, http.StatusUnauthorized, AccountDisabledMessage, "ACCOUNT_DISABLED")
				return
			}

			if dbTokenVersion != claims.TokenVersion {
				ClearSessionCookie(w, cookieSecure)
				writeJSONError(w, http.StatusUnauthorized, "Sessão revogada. Faça login novamente.")
				return
			}

			// Autoridade do perfil vem sempre do banco de dados
			claims.Perfil = dbPerfil
			observability.SetRequestUserID(r.Context(), claims.Subject)

			ctx := context.WithValue(r.Context(), claimsContextKey, claims)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func RequireAdmin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		claims, ok := ClaimsFromContext(r.Context())
		if !ok {
			writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
			return
		}
		if claims.Perfil != "ADMIN" {
			observability.LogSecurityEvent(r, "rbac_denied",
				slog.String("perfil", claims.Perfil),
				slog.String("required_role", "ADMIN"),
			)
			writeJSONError(w, http.StatusForbidden, "Acesso restrito a administradores.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// RequireCurador permite acesso a ADMIN e INSTRUTOR (exclusivo para curadoria de questões).
func RequireCurador(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		claims, ok := ClaimsFromContext(r.Context())
		if !ok {
			writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
			return
		}
		if claims.Perfil != "ADMIN" && claims.Perfil != "INSTRUTOR" {
			observability.LogSecurityEvent(r, "rbac_denied",
				slog.String("perfil", claims.Perfil),
				slog.String("required_role", "ADMIN|INSTRUTOR"),
			)
			writeJSONError(w, http.StatusForbidden, "Acesso restrito a administradores e instrutores.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSONError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": message})
}

func writeJSONErrorWithCode(w http.ResponseWriter, status int, message, code string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{
		"error": message,
		"code":  code,
	})
}
