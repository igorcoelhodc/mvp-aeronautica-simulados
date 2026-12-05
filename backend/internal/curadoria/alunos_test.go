package curadoria

import (
	"net/http"
	"testing"
)

func TestValidateCreateInstrutorRequest(t *testing.T) {
	if _, _, errMsg := validateCreateInstrutorRequest(createInstrutorRequest{
		Nome:  "Ab",
		Email: "instrutor@aeronauticasimulados.com.br",
		Senha: "password123",
	}); errMsg == "" {
		t.Fatal("esperava erro para nome curto")
	}

	if _, _, errMsg := validateCreateInstrutorRequest(createInstrutorRequest{
		Nome:  "Instrutor Silva",
		Email: "email-invalido",
		Senha: "password123",
	}); errMsg == "" {
		t.Fatal("esperava erro para e-mail inválido")
	}

	if _, _, errMsg := validateCreateInstrutorRequest(createInstrutorRequest{
		Nome:  "Instrutor Silva",
		Email: "instrutor@aeronauticasimulados.com.br",
		Senha: "123",
	}); errMsg == "" {
		t.Fatal("esperava erro para senha curta")
	}

	nome, email, errMsg := validateCreateInstrutorRequest(createInstrutorRequest{
		Nome:  "  Cmte. João  ",
		Email: "  Joao@AeronauticaSimulados.com.br ",
		Senha: "password123",
	})
	if errMsg != "" || nome != "Cmte. João" || email != "joao@aeronauticasimulados.com.br" {
		t.Fatalf("validação válida falhou: nome=%q email=%q err=%q", nome, email, errMsg)
	}
}

func TestValidatePerfilChange(t *testing.T) {
	adminID := "11111111-1111-4111-8111-111111111111"
	userID := "22222222-2222-4222-8222-222222222222"

	if status, msg := validatePerfilChange(adminID, adminID, "ADMIN", "INSTRUTOR"); status != http.StatusForbidden || msg == "" {
		t.Fatalf("esperava 403 ao alterar própria sessão, obteve %d (%s)", status, msg)
	}

	if status, msg := validatePerfilChange(adminID, userID, "ADMIN", "INSTRUTOR"); status != http.StatusForbidden || msg == "" {
		t.Fatalf("esperava 403 ao alterar conta ADMIN, obteve %d (%s)", status, msg)
	}

	if status, msg := validatePerfilChange(adminID, userID, "ALUNO", "ADMIN"); status != http.StatusBadRequest || msg == "" {
		t.Fatalf("esperava 400 ao tentar promover para ADMIN, obteve %d (%s)", status, msg)
	}

	if status, msg := validatePerfilChange(adminID, userID, "ALUNO", "INSTRUTOR"); status != 0 || msg != "" {
		t.Fatalf("esperava permissão para ALUNO -> INSTRUTOR, obteve %d (%s)", status, msg)
	}

	if status, msg := validatePerfilChange(adminID, userID, "INSTRUTOR", "ALUNO"); status != 0 || msg != "" {
		t.Fatalf("esperava permissão para INSTRUTOR -> ALUNO, obteve %d (%s)", status, msg)
	}
}
