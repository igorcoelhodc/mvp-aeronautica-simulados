package simulado

import (
	"testing"
	"time"
)

func TestExamExpirationCalculation(t *testing.T) {
	inicio := time.Date(2026, 12, 3, 21, 0, 0, 0, time.UTC)
	expira := calcExpiraEm(inicio, 30)

	// Deve incluir exatamente 30 min + 30s de tolerância de rede
	expected := inicio.Add(30*time.Minute + 30*time.Second)
	if !expira.Equal(expected) {
		t.Fatalf("esperava expira_em=%v, obteve %v", expected, expira)
	}

	// Dentro dos 30s de tolerância ainda não expirou
	dentroTolerancia := inicio.Add(30*time.Minute + 20*time.Second)
	if isExamExpired(&expira, inicio, 30, dentroTolerancia) {
		t.Fatal("não deveria considerar expirado dentro dos 30s de tolerância")
	}

	// Após 30m31s já expirou no servidor
	aposPrazo := inicio.Add(30*time.Minute + 31*time.Second)
	if !isExamExpired(&expira, inicio, 30, aposPrazo) {
		t.Fatal("deveria considerar expirado após expira_em")
	}

	// Fallback quando expira_em for nil
	if !isExamExpired(nil, inicio, 30, aposPrazo) {
		t.Fatal("fallback sem expira_em também deveria considerar expirado após 30m31s")
	}
}

func TestCalcTempoRestanteSegundos(t *testing.T) {
	// Iniciado há 31 minutos -> cronômetro exibido ao aluno deve ser 0 (não expõe +30s de tolerância)
	iniciadoHa31Min := time.Now().Add(-31 * time.Minute)
	if got := calcTempoRestanteSegundos(iniciadoHa31Min, 30); got != 0 {
		t.Fatalf("esperava 0 segundos restantes, obteve %d", got)
	}

	// Iniciado há 10 minutos -> ~1200 segundos restantes
	iniciadoHa10Min := time.Now().Add(-10 * time.Minute)
	got := calcTempoRestanteSegundos(iniciadoHa10Min, 30)
	if got < 1198 || got > 1201 {
		t.Fatalf("esperava ~1200 segundos restantes, obteve %d", got)
	}
}
