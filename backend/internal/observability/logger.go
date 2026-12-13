package observability

import (
	"context"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5/middleware"
)

type clientIPCtxKey struct{}
type requestMetaCtxKey struct{}

// RequestMeta armazena metadados mutáveis preenchidos durante o ciclo da requisição
// (como user_id após autenticação) para que o middleware HTTP possa registrá-los ao final.
type RequestMeta struct {
	UserID string
}

// InitLogger configura o logger global slog em JSON escrevendo em os.Stdout
// com nível lido da variável de ambiente LOG_LEVEL (padrão INFO).
func InitLogger() *slog.Logger {
	logger := NewJSONLogger(os.Stdout, os.Getenv("LOG_LEVEL"))
	slog.SetDefault(logger)
	return logger
}

// NewJSONLogger cria um *slog.Logger JSON para um io.Writer e nível configurável.
func NewJSONLogger(w io.Writer, levelStr string) *slog.Logger {
	if w == nil {
		w = os.Stdout
	}
	opts := &slog.HandlerOptions{
		Level: parseLogLevel(levelStr),
	}
	return slog.New(slog.NewJSONHandler(w, opts))
}

func parseLogLevel(raw string) slog.Level {
	switch strings.ToUpper(strings.TrimSpace(raw)) {
	case "DEBUG":
		return slog.LevelDebug
	case "WARN", "WARNING":
		return slog.LevelWarn
	case "ERROR":
		return slog.LevelError
	default:
		return slog.LevelInfo
	}
}

// WithClientIP armazena o IP real resolvido do cliente no contexto da requisição.
func WithClientIP(ctx context.Context, ip string) context.Context {
	return context.WithValue(ctx, clientIPCtxKey{}, strings.TrimSpace(ip))
}

// ClientIPFromContext recupera o IP real armazenado no contexto ou faz fallback seguro para r.RemoteAddr.
func ClientIPFromContext(ctx context.Context, r *http.Request) string {
	if ctx != nil {
		if ip, ok := ctx.Value(clientIPCtxKey{}).(string); ok && ip != "" {
			return ip
		}
	}
	if r == nil {
		return ""
	}
	remote := strings.TrimSpace(r.RemoteAddr)
	if host, _, err := net.SplitHostPort(remote); err == nil && host != "" {
		return host
	}
	return remote
}

// WithRequestMeta injeta um ponteiro RequestMeta mutável no contexto da requisição.
func WithRequestMeta(ctx context.Context, meta *RequestMeta) context.Context {
	return context.WithValue(ctx, requestMetaCtxKey{}, meta)
}

// SetRequestUserID preenche o user_id autenticado no RequestMeta do contexto, se presente.
func SetRequestUserID(ctx context.Context, userID string) {
	if ctx == nil || userID == "" {
		return
	}
	if meta, ok := ctx.Value(requestMetaCtxKey{}).(*RequestMeta); ok && meta != nil {
		meta.UserID = userID
	}
}

// RequestUserIDFromContext retorna o user_id preenchido no RequestMeta do contexto.
func RequestUserIDFromContext(ctx context.Context) string {
	if ctx == nil {
		return ""
	}
	if meta, ok := ctx.Value(requestMetaCtxKey{}).(*RequestMeta); ok && meta != nil {
		return meta.UserID
	}
	return ""
}

// MaskEmail mascara um e-mail para logs (ex.: "ig***@dominio.com") preservando privacidade (LGPD).
func MaskEmail(email string) string {
	cleaned := strings.TrimSpace(strings.ToLower(email))
	if cleaned == "" {
		return "***"
	}
	atIdx := strings.IndexByte(cleaned, '@')
	if atIdx <= 0 || atIdx == len(cleaned)-1 {
		return "***"
	}
	local := cleaned[:atIdx]
	domain := cleaned[atIdx+1:]

	runes := []rune(local)
	prefixLen := 2
	if len(runes) <= 2 {
		prefixLen = 1
	}
	return string(runes[:prefixLen]) + "***@" + domain
}

// TruncateUserAgent sanitiza quebras de linha e limita o tamanho do User-Agent em logs.
func TruncateUserAgent(ua string, maxLen int) string {
	cleaned := strings.ReplaceAll(strings.ReplaceAll(strings.TrimSpace(ua), "\n", " "), "\r", " ")
	if maxLen <= 0 || utf8.RuneCountInString(cleaned) <= maxLen {
		return cleaned
	}
	runes := []rune(cleaned)
	return string(runes[:maxLen]) + "..."
}

// LogSecurityEvent emite um evento de segurança estruturado em nível WARN via slog.
func LogSecurityEvent(r *http.Request, event string, attrs ...slog.Attr) {
	var ctx context.Context
	var reqID, method, path, clientIP, userID string
	if r != nil {
		ctx = r.Context()
		reqID = middleware.GetReqID(ctx)
		method = r.Method
		path = r.URL.Path
		clientIP = ClientIPFromContext(ctx, r)
		userID = RequestUserIDFromContext(ctx)
	} else {
		ctx = context.Background()
	}

	allAttrs := make([]slog.Attr, 0, 7+len(attrs))
	allAttrs = append(allAttrs,
		slog.String("log_type", "security_event"),
		slog.String("event", event),
		slog.String("client_ip", clientIP),
		slog.String("request_id", reqID),
		slog.String("method", method),
		slog.String("path", path),
	)
	if userID != "" {
		allAttrs = append(allAttrs, slog.String("user_id", userID))
	}
	allAttrs = append(allAttrs, attrs...)

	reason := ""
	for _, attr := range attrs {
		if attr.Key == "reason" {
			reason = attr.Value.String()
			break
		}
		if attr.Key == "required_role" && reason == "" {
			reason = "required:" + attr.Value.String()
		}
	}

	RecordSecurityEvent(SecurityEventRecord{
		Event:    event,
		ClientIP: clientIP,
		Method:   method,
		Path:     path,
		Reason:   reason,
	})

	slog.Default().LogAttrs(ctx, slog.LevelWarn, "security_event", allAttrs...)
}
