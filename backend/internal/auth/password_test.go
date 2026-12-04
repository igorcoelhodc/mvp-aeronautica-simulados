package auth

import (
	"context"
	"errors"
	"testing"
)

func TestDummyPasswordHash(t *testing.T) {
	ok, err := VerifyPassword("qualquer-senha-errada", DummyPasswordHash())
	if err != nil {
		t.Fatalf("erro inesperado ao verificar hash dummy: %v", err)
	}
	if ok {
		t.Fatal("hash dummy não deve validar uma senha aleatória")
	}
}

func TestArgonSemaphore_TimeoutWhenSaturated(t *testing.T) {
	// Preenche os 2 slots do semáforo
	argonSemaphore <- struct{}{}
	argonSemaphore <- struct{}{}
	defer func() {
		<-argonSemaphore
		<-argonSemaphore
	}()

	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	_, err := HashPasswordCtx(ctx, "MinhaSenhaForte123")
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("esperava context.Canceled com fila saturada, obteve: %v", err)
	}
}
