# Estágio de build
FROM golang:1.27-alpine AS builder

WORKDIR /src

RUN apk add --no-cache git ca-certificates

COPY backend/go.mod backend/go.sum ./
RUN go mod download

COPY backend/ ./

RUN CGO_ENABLED=0 GOOS=linux go build -mod=readonly -trimpath -ldflags="-s -w" -o /out/api ./cmd/api

# Estágio final mínimo
FROM alpine:3.20

RUN apk add --no-cache ca-certificates tzdata && \
    adduser -D -H -u 10001 appuser && \
    mkdir -p /data/uploads /app/migrations && \
    chown -R appuser:appuser /data/uploads

WORKDIR /app
COPY --from=builder /out/api /app/api
COPY database/migrations/ /app/migrations/

USER appuser

EXPOSE 8080

ENTRYPOINT ["/app/api"]
