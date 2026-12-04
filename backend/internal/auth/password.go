package auth

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"time"

	"golang.org/x/crypto/argon2"
)

const (
	argonMemory       uint32 = 64 * 1024 // 64 MiB
	argonTime         uint32 = 3
	argonThreads      uint8  = 2
	argonKeyLen       uint32 = 32
	saltLen                  = 16
	argonMaxParallel         = 2
	argonQueueTimeout        = 4 * time.Second
)

// ErrArgonBusy indica saturação da fila de hashing/verificação Argon2id (evita OOM em containers de 768 MiB).
var ErrArgonBusy = errors.New("servidor temporariamente sobrecarregado para validar credenciais")

// Semáforo global limitando operações simultâneas de Argon2id (2 x 64 MiB = ~128 MiB de pico).
var argonSemaphore = make(chan struct{}, argonMaxParallel)

// Hash dummy pré-calculado na inicialização para verificação em tempo constante quando o e-mail não existe.
var dummyPasswordHash string

func init() {
	salt := []byte("0123456789abcdef")
	hash := argon2.IDKey([]byte("dummy-constant-time-password"), salt, argonTime, argonMemory, argonThreads, argonKeyLen)
	dummyPasswordHash = fmt.Sprintf(
		"$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s",
		argon2.Version,
		argonMemory,
		argonTime,
		argonThreads,
		base64.RawStdEncoding.EncodeToString(salt),
		base64.RawStdEncoding.EncodeToString(hash),
	)
}

func DummyPasswordHash() string {
	return dummyPasswordHash
}

func acquireArgonSlot(ctx context.Context) error {
	if ctx == nil {
		ctx = context.Background()
	}
	timer := time.NewTimer(argonQueueTimeout)
	defer timer.Stop()

	select {
	case argonSemaphore <- struct{}{}:
		return nil
	case <-timer.C:
		return ErrArgonBusy
	case <-ctx.Done():
		return ctx.Err()
	}
}

func releaseArgonSlot() {
	<-argonSemaphore
}

// HashPassword gera o hash Argon2id no formato PHC padrão.
func HashPassword(password string) (string, error) {
	return HashPasswordCtx(context.Background(), password)
}

// HashPasswordCtx gera o hash Argon2id respeitando o semáforo global de concorrência.
func HashPasswordCtx(ctx context.Context, password string) (string, error) {
	if err := acquireArgonSlot(ctx); err != nil {
		return "", err
	}
	defer releaseArgonSlot()

	salt := make([]byte, saltLen)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("falha ao gerar salt aleatório: %w", err)
	}

	hash := argon2.IDKey([]byte(password), salt, argonTime, argonMemory, argonThreads, argonKeyLen)

	b64Salt := base64.RawStdEncoding.EncodeToString(salt)
	b64Hash := base64.RawStdEncoding.EncodeToString(hash)

	encoded := fmt.Sprintf(
		"$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s",
		argon2.Version,
		argonMemory,
		argonTime,
		argonThreads,
		b64Salt,
		b64Hash,
	)

	return encoded, nil
}

// VerifyPassword compara uma senha em texto puro com um hash Argon2id em tempo constante.
func VerifyPassword(password, encodedHash string) (bool, error) {
	return VerifyPasswordCtx(context.Background(), password, encodedHash)
}

// VerifyPasswordCtx compara senha e hash Argon2id respeitando o semáforo global de concorrência.
func VerifyPasswordCtx(ctx context.Context, password, encodedHash string) (bool, error) {
	parts := strings.Split(encodedHash, "$")
	if len(parts) != 6 || parts[1] != "argon2id" {
		return false, errors.New("formato de hash Argon2id inválido")
	}

	var version int
	if _, err := fmt.Sscanf(parts[2], "v=%d", &version); err != nil {
		return false, errors.New("versão Argon2id inválida")
	}
	if version != argon2.Version {
		return false, errors.New("versão Argon2id incompatível")
	}

	var memory, iterations uint32
	var threads uint8
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &memory, &iterations, &threads); err != nil {
		return false, errors.New("parâmetros Argon2id inválidos")
	}
	if memory == 0 || iterations == 0 || threads == 0 {
		return false, errors.New("parâmetros Argon2id inválidos")
	}

	salt, err := base64.RawStdEncoding.DecodeString(parts[4])
	if err != nil || len(salt) == 0 {
		return false, errors.New("salt Argon2id inválido")
	}

	expectedHash, err := base64.RawStdEncoding.DecodeString(parts[5])
	if err != nil || len(expectedHash) == 0 {
		return false, errors.New("hash Argon2id inválido")
	}

	if err := acquireArgonSlot(ctx); err != nil {
		return false, err
	}
	defer releaseArgonSlot()

	computedHash := argon2.IDKey(
		[]byte(password),
		salt,
		iterations,
		memory,
		threads,
		uint32(len(expectedHash)),
	)

	if subtle.ConstantTimeCompare(expectedHash, computedHash) == 1 {
		return true, nil
	}

	return false, nil
}
