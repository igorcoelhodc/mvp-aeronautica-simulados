package config

import (
	"strings"
	"testing"
)

func setBaseConfigEnv(t *testing.T) {
	t.Helper()
	t.Setenv("DATABASE_URL", "postgres://user:pass@localhost:5432/db?sslmode=disable")
	t.Setenv("JWT_SECRET", "jwt_secret_valido_com_mais_de_32_caracteres_123456")
	t.Setenv("ANALYTICS_IP_SALT", "analytics_salt_valido_com_mais_de_32_caracteres_7890")
	t.Setenv("API_PORT", "8080")
	t.Setenv("JWT_EXPIRES_HOURS", "24")
}

func TestLoadConfig_AnalyticsIPSaltValidation(t *testing.T) {
	t.Run("valido com segredos distintos", func(t *testing.T) {
		setBaseConfigEnv(t)
		t.Setenv("COOKIE_SECURE", "true")
		t.Setenv("TRUST_CLOUDFLARE_HEADERS", "true")

		cfg, err := Load()
		if err != nil {
			t.Fatalf("esperava nil, recebeu erro: %v", err)
		}
		if cfg.AnalyticsIPSalt == cfg.JWTSecret {
			t.Fatalf("AnalyticsIPSalt não deve ser igual a JWTSecret")
		}
		if !cfg.CookieSecure || !cfg.TrustCloudflareHeaders {
			t.Fatalf("esperava CookieSecure=true e TrustCloudflareHeaders=true")
		}
	})

	t.Run("erro quando ANALYTICS_IP_SALT ausente", func(t *testing.T) {
		setBaseConfigEnv(t)
		t.Setenv("ANALYTICS_IP_SALT", "")

		_, err := Load()
		if err == nil {
			t.Fatal("esperava erro quando ANALYTICS_IP_SALT está ausente")
		}
		if !strings.Contains(err.Error(), "ANALYTICS_IP_SALT") {
			t.Fatalf("mensagem de erro inesperada: %v", err)
		}
	})

	t.Run("erro quando ANALYTICS_IP_SALT menor que 32 caracteres", func(t *testing.T) {
		setBaseConfigEnv(t)
		t.Setenv("ANALYTICS_IP_SALT", "curto_demais_31_caracteres_1234")

		_, err := Load()
		if err == nil {
			t.Fatal("esperava erro quando ANALYTICS_IP_SALT tem menos de 32 caracteres")
		}
		if !strings.Contains(err.Error(), "32 caracteres") {
			t.Fatalf("mensagem de erro inesperada: %v", err)
		}
	})

	t.Run("erro quando ANALYTICS_IP_SALT igual a JWT_SECRET", func(t *testing.T) {
		setBaseConfigEnv(t)
		same := "segredo_identico_com_mais_de_32_caracteres_000000"
		t.Setenv("JWT_SECRET", same)
		t.Setenv("ANALYTICS_IP_SALT", same)

		_, err := Load()
		if err == nil {
			t.Fatal("esperava erro quando ANALYTICS_IP_SALT é igual a JWT_SECRET")
		}
		if !strings.Contains(err.Error(), "diferente de JWT_SECRET") {
			t.Fatalf("mensagem de erro inesperada: %v", err)
		}
	})
}
