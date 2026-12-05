#!/usr/bin/env bash
set -euo pipefail

SKIP_BACKUP="false"
for arg in "$@"; do
  case "$arg" in
    --skip-backup)
      SKIP_BACKUP="true"
      ;;
    *)
      echo "Argumento desconhecido: $arg" >&2
      echo "Uso: $0 [--skip-backup]" >&2
      exit 1
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "$ROOT_DIR"

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"

if [[ ! -f ".env" ]]; then
  echo "Erro: arquivo .env não encontrado em ${ROOT_DIR}." >&2
  exit 1
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Erro: há alterações locais não commitadas na VM. Faça commit/stash antes do deploy (anti-drift)." >&2
  git status --short >&2
  exit 1
fi

echo "1/6 Atualizando repositório (git pull --ff-only)..."
git pull --ff-only

echo "2/6 Construindo imagens Docker (${COMPOSE_FILE})..."
docker compose -f "$COMPOSE_FILE" build

if [[ "$SKIP_BACKUP" == "false" ]]; then
  echo "3/6 Executando backup pré-deploy..."
  "${ROOT_DIR}/scripts/backup.sh"
else
  echo "3/6 Backup pré-deploy ignorado (--skip-backup)."
fi

echo "4/6 Subindo containers atualizados..."
docker compose -f "$COMPOSE_FILE" up -d --remove-orphans

wait_for_healthy() {
  local service="$1"
  local timeout_sec=90
  local elapsed=0

  local cid
  cid="$(docker compose -f "$COMPOSE_FILE" ps -q "$service")"
  if [[ -z "$cid" ]]; then
    echo "Erro: container do serviço '${service}' não encontrado." >&2
    return 1
  fi

  while (( elapsed < timeout_sec )); do
    local status
    status="$(docker inspect --format='{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$cid")"
    if [[ "$status" == "healthy" ]]; then
      echo "Serviço '${service}' está healthy."
      return 0
    fi
    if [[ "$status" == "unhealthy" ]]; then
      echo "Erro: serviço '${service}' ficou unhealthy." >&2
      docker compose -f "$COMPOSE_FILE" logs --tail=50 "$service" >&2 || true
      return 1
    fi
    sleep 3
    elapsed=$((elapsed + 3))
  done

  echo "Erro: timeout aguardando '${service}' ficar healthy." >&2
  docker compose -f "$COMPOSE_FILE" logs --tail=50 "$service" >&2 || true
  return 1
}

echo "5/6 Aguardando healthchecks reais (postgres, backend, caddy)..."
wait_for_healthy postgres
wait_for_healthy backend
wait_for_healthy caddy

echo "6/6 Limpando imagens antigas não utilizadas..."
docker image prune -f

echo "Deploy concluído com sucesso!"
