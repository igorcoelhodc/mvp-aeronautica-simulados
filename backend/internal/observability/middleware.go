package observability

import (
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5/middleware"
)

const maxLoggedUserAgentLen = 160

// HTTPMiddleware registra logs estruturados JSON para cada requisição HTTP,
// substituindo o middleware.Logger em texto puro do chi.
func HTTPMiddleware(clientIPFn func(*http.Request) string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()

			clientIP := ""
			if clientIPFn != nil {
				clientIP = clientIPFn(r)
			}
			if clientIP == "" {
				clientIP = ClientIPFromContext(r.Context(), r)
			}

			meta := &RequestMeta{}
			ctx := WithClientIP(r.Context(), clientIP)
			ctx = WithRequestMeta(ctx, meta)
			r = r.WithContext(ctx)

			ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
			next.ServeHTTP(ww, r)

			status := ww.Status()
			if status == 0 {
				status = http.StatusOK
			}

			RecordHTTPStatus(status)

			latencyMs := float64(time.Since(start).Microseconds()) / 1000.0
			level := levelForStatus(status)

			attrs := []slog.Attr{
				slog.String("log_type", "http_access"),
				slog.String("request_id", middleware.GetReqID(ctx)),
				slog.String("method", r.Method),
				slog.String("path", r.URL.Path),
				slog.Int("status", status),
				slog.Float64("latency_ms", latencyMs),
				slog.Int("bytes", ww.BytesWritten()),
				slog.String("client_ip", clientIP),
				slog.String("user_agent", TruncateUserAgent(r.UserAgent(), maxLoggedUserAgentLen)),
			}
			if meta.UserID != "" {
				attrs = append(attrs, slog.String("user_id", meta.UserID))
			}

			slog.Default().LogAttrs(ctx, level, "http_request", attrs...)
		})
	}
}

func levelForStatus(status int) slog.Level {
	switch {
	case status >= 500:
		return slog.LevelError
	case status == http.StatusNotFound:
		return slog.LevelInfo
	case status >= 400:
		return slog.LevelWarn
	default:
		return slog.LevelInfo
	}
}
