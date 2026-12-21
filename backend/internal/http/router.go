package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"aeronautica-simulados/backend/internal/analytics"
	"aeronautica-simulados/backend/internal/auth"
	"aeronautica-simulados/backend/internal/config"
	"aeronautica-simulados/backend/internal/curadoria"
	"aeronautica-simulados/backend/internal/observability"
	"aeronautica-simulados/backend/internal/ratelimit"
	"aeronautica-simulados/backend/internal/simulado"
	"aeronautica-simulados/backend/internal/study"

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

// healthHandler verifica a conectividade com o banco sem expor detalhes internos de erro.
func healthHandler(pingFn func(context.Context) error) http.HandlerFunc {
	return func(w http.ResponseWriter, req *http.Request) {
		pingCtx, cancel := context.WithTimeout(req.Context(), 3*time.Second)
		defer cancel()

		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if err := pingFn(pingCtx); err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			_ = json.NewEncoder(w).Encode(map[string]string{
				"status": "degraded",
				"db":     "unreachable",
			})
			return
		}

		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(map[string]string{
			"status": "ok",
			"db":     "ok",
		})
	}
}

func NewRouter(ctx context.Context, pool *pgxpool.Pool, tokens *auth.TokenManager, cfg *config.Config) http.Handler {
	r := chi.NewRouter()

	ipKeyFn := func(req *http.Request) string {
		return ratelimit.ResolveClientIP(req, cfg.TrustCloudflareHeaders)
	}

	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(observability.HTTPMiddleware(ipKeyFn))
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(30 * time.Second))
	r.Use(maxBodyBytesMiddleware)
	r.Use(CSRFMiddleware)

	// Limitadores em memória com limpeza periódica
	loginIPLimiter := ratelimit.NewLimiter(ctx, 10, 5)
	loginPairLimiter := ratelimit.NewLimiter(ctx, 5, 5)
	registerLimiter := ratelimit.NewLimiter(ctx, 5, 3)
	changePassLimiter := ratelimit.NewLimiter(ctx, 5, 3)
	telemetryLimiter := ratelimit.NewLimiter(ctx, 60, 20)
	simuladoCreateLimiter := ratelimit.NewLimiterWithRate(ctx, 10.0/3600.0, 5)
	deckCreateShareLimiter := ratelimit.NewLimiter(ctx, 10, 5)
	deckCardCrudLimiter := ratelimit.NewLimiter(ctx, 60, 20)

	userOrIPKeyFn := func(req *http.Request) string {
		if claims, ok := auth.ClaimsFromContext(req.Context()); ok {
			return "user:" + claims.Subject
		}
		return "ip:" + ipKeyFn(req)
	}

	authHandler := auth.NewHandler(pool, tokens, cfg.CookieSecure, cfg.TrustCloudflareHeaders, loginPairLimiter)
	curadoriaHandler := curadoria.NewHandler(pool, cfg.UploadsDir)
	simuladoHandler := simulado.NewHandler(pool)
	analyticsHandler := analytics.NewHandler(pool, tokens, cfg.AnalyticsIPSalt, cfg.TrustCloudflareHeaders)
	studyRepo := study.NewPostgresRepository(pool)
	studyService := study.NewService(studyRepo)
	studyHandler := study.NewHandler(studyService)

	r.Route("/api", func(r chi.Router) {
		r.Get("/health", healthHandler(pool.Ping))

		r.With(ratelimit.Middleware(telemetryLimiter, ipKeyFn)).Post("/telemetry/events", analyticsHandler.RecordEvent)

		r.Route("/auth", func(r chi.Router) {
			r.With(ratelimit.Middleware(registerLimiter, ipKeyFn)).Post("/register", authHandler.Register)
			r.With(ratelimit.Middleware(loginIPLimiter, ipKeyFn)).Post("/login", authHandler.Login)
			r.Post("/logout", authHandler.Logout)

			r.With(auth.RequireAuth(tokens, pool, cfg.CookieSecure)).Get("/me", authHandler.Me)
			r.With(
				auth.RequireAuth(tokens, pool, cfg.CookieSecure),
				ratelimit.Middleware(changePassLimiter, userOrIPKeyFn),
			).Post("/alterar-senha", authHandler.AlterarSenha)
		})

		r.With(auth.RequireAuth(tokens, pool, cfg.CookieSecure)).Get("/cursos", curadoriaHandler.ListCursosPublic)
		r.With(auth.RequireAuth(tokens, pool, cfg.CookieSecure)).Get("/categorias", curadoriaHandler.ListCategorias)
		r.With(auth.RequireAuth(tokens, pool, cfg.CookieSecure)).Patch("/me/preferencias", authHandler.UpdatePreferencias)

		r.Route("/simulados", func(r chi.Router) {
			r.Use(auth.RequireAuth(tokens, pool, cfg.CookieSecure))

			r.With(ratelimit.Middleware(simuladoCreateLimiter, userOrIPKeyFn)).Post("/", simuladoHandler.Create)
			r.Get("/", simuladoHandler.List)
			r.Get("/{id}", simuladoHandler.GetByID)
			r.Post("/{id}/finalizar", simuladoHandler.Finalize)
		})

		r.Route("/estudos", func(r chi.Router) {
			r.Use(auth.RequireAuth(tokens, pool, cfg.CookieSecure))

			r.Get("/resumo", studyHandler.GetResumo)
			r.Post("/flashcards/gerar", studyHandler.GerarFlashcards)
			r.Post("/revisoes", studyHandler.SalvarRevisao)

			r.Get("/decks", studyHandler.ListDecks)
			r.With(ratelimit.Middleware(deckCreateShareLimiter, userOrIPKeyFn)).Post("/decks", studyHandler.CreateDeck)

			// Rotas estáticas antes de /decks/{id}
			r.With(ratelimit.Middleware(deckCreateShareLimiter, userOrIPKeyFn)).Post("/decks/autorais", studyHandler.CreateAuthorialDeck)
			r.Get("/decks/comunidade", studyHandler.ListCommunityDecks)
			r.Get("/decks/compartilhados/{shareCode}", studyHandler.GetSharedDeckPreview)
			r.With(ratelimit.Middleware(deckCreateShareLimiter, userOrIPKeyFn)).Post("/decks/compartilhados/{shareCode}/salvar", studyHandler.SaveSharedDeck)
			r.Delete("/decks/salvos/{deckId}", studyHandler.RemoveThirdPartySavedDeck)
			r.Post("/decks/cartas/{cartaId}/avaliar", studyHandler.SaveAuthorialCardReview)

			r.With(ratelimit.Middleware(deckCreateShareLimiter, userOrIPKeyFn)).Put("/decks/{id}", studyHandler.UpdateAuthorialDeck)
			r.Delete("/decks/{id}", studyHandler.DeleteDeck)
			r.Post("/decks/{id}/estudar", studyHandler.StudyAuthorialDeck)
			r.With(ratelimit.Middleware(deckCreateShareLimiter, userOrIPKeyFn)).Post("/decks/{id}/denunciar", studyHandler.ReportDeck)

			r.Get("/decks/{id}/cartas", studyHandler.ListDeckCards)
			r.With(ratelimit.Middleware(deckCardCrudLimiter, userOrIPKeyFn)).Post("/decks/{id}/cartas", studyHandler.CreateDeckCard)
			r.With(ratelimit.Middleware(deckCardCrudLimiter, userOrIPKeyFn)).Put("/decks/{id}/cartas/{cartaId}", studyHandler.UpdateDeckCard)
			r.With(ratelimit.Middleware(deckCardCrudLimiter, userOrIPKeyFn)).Delete("/decks/{id}/cartas/{cartaId}", studyHandler.DeleteDeckCard)
		})

		r.Route("/admin", func(r chi.Router) {
			r.Use(auth.RequireAuth(tokens, pool, cfg.CookieSecure))

			// Curadoria de questões (ADMIN e INSTRUTOR)
			r.Group(func(r chi.Router) {
				r.Use(auth.RequireCurador)
				r.Post("/uploads", curadoriaHandler.UploadImagem)
				r.Get("/questoes", curadoriaHandler.ListQuestoes)
				r.Post("/questoes", curadoriaHandler.CreateQuestao)
				r.Put("/questoes/{id}", curadoriaHandler.UpdateQuestao)
				r.Delete("/questoes/{id}", curadoriaHandler.DeleteQuestao)
			})

			// Administração completa (somente ADMIN)
			r.Group(func(r chi.Router) {
				r.Use(auth.RequireAdmin)
				r.Get("/cursos", curadoriaHandler.ListCursosAdmin)
				r.Post("/cursos", curadoriaHandler.CreateCurso)
				r.Put("/cursos/{id}", curadoriaHandler.UpdateCurso)
				r.Delete("/cursos/{id}", curadoriaHandler.DeleteCurso)
				r.Post("/categorias", curadoriaHandler.CreateCategoria)
				r.Put("/categorias/{id}", curadoriaHandler.UpdateCategoria)
				r.Get("/alunos", curadoriaHandler.ListAlunos)
				r.Patch("/alunos/{id}/status", curadoriaHandler.UpdateStatusAluno)
				r.Post("/alunos/{id}/reset-senha", curadoriaHandler.ResetSenhaAluno)
				r.Post("/instrutores", curadoriaHandler.CreateInstrutor)
				r.Patch("/usuarios/{id}/perfil", curadoriaHandler.UpdatePerfilUsuario)
				r.Get("/metricas", curadoriaHandler.GetAdminMetricas)
				r.Get("/analytics/resumo", analyticsHandler.GetResumo)
				r.Get("/decks", studyHandler.ListAdminDecks)
				r.Put("/decks/{id}/moderacao", studyHandler.ModerateDeck)
			})
		})
	})

	return r
}
