package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"aeronautica-simulados/backend/internal/analytics"
	"aeronautica-simulados/backend/internal/auth"
	"aeronautica-simulados/backend/internal/curadoria"
	"aeronautica-simulados/backend/internal/simulado"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5/pgxpool"
)

const maxJSONBodyBytes int64 = 1 << 20 // 1 MiB

// maxBodyBytesMiddleware limita o corpo das requisições JSON a 1 MiB,
// ignorando explicitamente a rota de upload de imagens antes de envolver r.Body.
func maxBodyBytesMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/admin/uploads") {
			next.ServeHTTP(w, r)
			return
		}
		if r.Body != nil {
			r.Body = http.MaxBytesReader(w, r.Body, maxJSONBodyBytes)
		}
		next.ServeHTTP(w, r)
	})
}

func NewRouter(pool *pgxpool.Pool, tokens *auth.TokenManager, uploadsDir string, analyticsSalt string) http.Handler {
	r := chi.NewRouter()

	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(30 * time.Second))
	r.Use(maxBodyBytesMiddleware)

	authHandler := auth.NewHandler(pool, tokens)
	curadoriaHandler := curadoria.NewHandler(pool, uploadsDir)
	simuladoHandler := simulado.NewHandler(pool)
	analyticsHandler := analytics.NewHandler(pool, tokens, analyticsSalt)

	r.Route("/api", func(r chi.Router) {
		r.Get("/health", func(w http.ResponseWriter, req *http.Request) {
			pingCtx, cancel := context.WithTimeout(req.Context(), 3*time.Second)
			defer cancel()

			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			if err := pool.Ping(pingCtx); err != nil {
				w.WriteHeader(http.StatusServiceUnavailable)
				_ = json.NewEncoder(w).Encode(map[string]string{
					"status":   "error",
					"database": "unreachable",
				})
				return
			}

			w.WriteHeader(http.StatusOK)
			_ = json.NewEncoder(w).Encode(map[string]string{
				"status":   "ok",
				"database": "connected",
			})
		})

		r.Post("/telemetry/events", analyticsHandler.RecordEvent)

		r.Route("/auth", func(r chi.Router) {
			r.Post("/register", authHandler.Register)
			r.Post("/login", authHandler.Login)
			r.With(auth.RequireAuth(tokens, pool)).Get("/me", authHandler.Me)
			r.With(auth.RequireAuth(tokens, pool)).Post("/alterar-senha", authHandler.AlterarSenha)
		})

		r.With(auth.RequireAuth(tokens, pool)).Get("/categorias", curadoriaHandler.ListCategorias)

		r.Route("/simulados", func(r chi.Router) {
			r.Use(auth.RequireAuth(tokens, pool))

			r.Post("/", simuladoHandler.Create)
			r.Get("/", simuladoHandler.List)
			r.Get("/{id}", simuladoHandler.GetByID)
			r.Post("/{id}/finalizar", simuladoHandler.Finalize)
		})

		r.Route("/admin", func(r chi.Router) {
			r.Use(auth.RequireAuth(tokens, pool))
			r.Use(auth.RequireAdmin)

			r.Post("/uploads", curadoriaHandler.UploadImagem)
			r.Post("/categorias", curadoriaHandler.CreateCategoria)
			r.Get("/questoes", curadoriaHandler.ListQuestoes)
			r.Post("/questoes", curadoriaHandler.CreateQuestao)
			r.Put("/questoes/{id}", curadoriaHandler.UpdateQuestao)
			r.Delete("/questoes/{id}", curadoriaHandler.DeleteQuestao)
			r.Get("/alunos", curadoriaHandler.ListAlunos)
			r.Patch("/alunos/{id}/status", curadoriaHandler.UpdateStatusAluno)
			r.Post("/alunos/{id}/reset-senha", curadoriaHandler.ResetSenhaAluno)
			r.Get("/analytics/resumo", analyticsHandler.GetResumo)
		})
	})

	return r
}
