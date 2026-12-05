package config

import (
	"errors"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Port                   string
	DatabaseURL            string
	JWTSecret              string
	JWTExpiresIn           time.Duration
	CookieSecure           bool
	TrustCloudflareHeaders bool
	UploadsDir             string
	MigrationsDir          string
	MigrationsIncludeSeed  bool
	AnalyticsIPSalt        string
	AdminBootstrapName     string
	AdminBootstrapEmail    string
	AdminBootstrapPassword string
}

func Load() (*Config, error) {
	port := strings.TrimSpace(os.Getenv("API_PORT"))
	if port == "" {
		port = "8080"
	}

	dbURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if dbURL == "" {
		return nil, errors.New("variável de ambiente DATABASE_URL é obrigatória")
	}

	jwtSecret := strings.TrimSpace(os.Getenv("JWT_SECRET"))
	if len(jwtSecret) < 32 {
		return nil, errors.New("variável de ambiente JWT_SECRET é obrigatória e deve ter pelo menos 32 caracteres")
	}

	expiresHours := 24
	if raw := strings.TrimSpace(os.Getenv("JWT_EXPIRES_HOURS")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed <= 0 {
			return nil, errors.New("JWT_EXPIRES_HOURS deve ser um número inteiro positivo")
		}
		expiresHours = parsed
	}

	adminName := strings.TrimSpace(os.Getenv("ADMIN_BOOTSTRAP_NAME"))
	if adminName == "" {
		adminName = "Administrador"
	}

	uploadsDir := strings.TrimSpace(os.Getenv("UPLOADS_DIR"))
	if uploadsDir == "" {
		uploadsDir = "/data/uploads"
	}

	migrationsDir := strings.TrimSpace(os.Getenv("MIGRATIONS_DIR"))
	if migrationsDir == "" {
		migrationsDir = "/app/migrations"
	}

	migrationsIncludeSeed := false
	if raw := strings.TrimSpace(os.Getenv("MIGRATIONS_INCLUDE_SEED")); raw != "" {
		parsed, err := strconv.ParseBool(raw)
		if err != nil {
			return nil, errors.New("MIGRATIONS_INCLUDE_SEED deve ser true ou false")
		}
		migrationsIncludeSeed = parsed
	}

	analyticsSalt := strings.TrimSpace(os.Getenv("ANALYTICS_IP_SALT"))
	if len(analyticsSalt) < 32 {
		return nil, errors.New("variável de ambiente ANALYTICS_IP_SALT é obrigatória e deve ter pelo menos 32 caracteres")
	}
	if analyticsSalt == jwtSecret {
		return nil, errors.New("variável de ambiente ANALYTICS_IP_SALT deve ser diferente de JWT_SECRET")
	}

	cookieSecure := false
	if raw := strings.TrimSpace(os.Getenv("COOKIE_SECURE")); raw != "" {
		parsed, err := strconv.ParseBool(raw)
		if err != nil {
			return nil, errors.New("COOKIE_SECURE deve ser true ou false")
		}
		cookieSecure = parsed
	}

	trustCF := false
	if raw := strings.TrimSpace(os.Getenv("TRUST_CLOUDFLARE_HEADERS")); raw != "" {
		parsed, err := strconv.ParseBool(raw)
		if err != nil {
			return nil, errors.New("TRUST_CLOUDFLARE_HEADERS deve ser true ou false")
		}
		trustCF = parsed
	}

	return &Config{
		Port:                   port,
		DatabaseURL:            dbURL,
		JWTSecret:              jwtSecret,
		JWTExpiresIn:           time.Duration(expiresHours) * time.Hour,
		CookieSecure:           cookieSecure,
		TrustCloudflareHeaders: trustCF,
		UploadsDir:             uploadsDir,
		MigrationsDir:          migrationsDir,
		MigrationsIncludeSeed:  migrationsIncludeSeed,
		AnalyticsIPSalt:        analyticsSalt,
		AdminBootstrapName:     adminName,
		AdminBootstrapEmail:    strings.ToLower(strings.TrimSpace(os.Getenv("ADMIN_BOOTSTRAP_EMAIL"))),
		AdminBootstrapPassword: os.Getenv("ADMIN_BOOTSTRAP_PASSWORD"),
	}, nil
}
