package main

import (
	"context"
	"errors"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"aeronautica-simulados/backend/internal/auth"
	"aeronautica-simulados/backend/internal/config"
	"aeronautica-simulados/backend/internal/db"
	httpapi "aeronautica-simulados/backend/internal/http"
	"aeronautica-simulados/backend/internal/importer"
	"aeronautica-simulados/backend/internal/observability"
)

func runHealthcheck() int {
	port := strings.TrimSpace(os.Getenv("API_PORT"))
	if port == "" {
		port = "8080"
	}

	client := &http.Client{Timeout: 3 * time.Second}
	resp, err := client.Get("http://127.0.0.1:" + port + "/api/health")
	if err != nil {
		return 1
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return 1
	}
	return 0
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "import-questions" {
		os.Exit(importer.RunCLI(context.Background(), os.Args[2:], os.Stdout, os.Stderr))
	}

	healthcheck := flag.Bool("healthcheck", false, "executa verificação de saúde da API local")
	flag.Parse()

	if *healthcheck {
		os.Exit(runHealthcheck())
	}

	observability.InitLogger()

	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("erro de configuração: %v", err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	pool, err := db.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("erro ao inicializar banco de dados: %v", err)
	}
	defer pool.Close()

	if err := db.RunMigrations(ctx, pool, cfg.MigrationsDir, cfg.MigrationsIncludeSeed); err != nil {
		log.Fatalf("erro ao executar migrações: %v", err)
	}

	if err := auth.BootstrapAdmin(ctx, pool, cfg.AdminBootstrapName, cfg.AdminBootstrapEmail, cfg.AdminBootstrapPassword); err != nil {
		log.Fatalf("erro no bootstrap de administrador: %v", err)
	}

	tokens := auth.NewTokenManager(cfg.JWTSecret, cfg.JWTExpiresIn)
	router := httpapi.NewRouter(ctx, pool, tokens, cfg)

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 20, // 1 MiB
	}

	go func() {
		log.Printf("API Aeronáutica Simulados ouvindo em :%s", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("erro no servidor HTTP: %v", err)
		}
	}()

	<-ctx.Done()
	log.Println("encerrando servidor HTTP...")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("erro ao encerrar servidor: %v", err)
	}
}
