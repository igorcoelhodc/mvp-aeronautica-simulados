#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "$ROOT_DIR"

if [[ -f ".env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source ".env"
  set +a
fi

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
BACKUP_DIR="${BACKUP_DIR:-${ROOT_DIR}/backups}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"

if [[ -z "${POSTGRES_USER:-}" || -z "${POSTGRES_DB:-}" ]]; then
  echo "Erro: POSTGRES_USER e POSTGRES_DB devem estar definidos no .env ou no ambiente." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
FINAL_FILE="${BACKUP_DIR}/aeronautica_${TIMESTAMP}.sql.gz"
TMP_FILE="${FINAL_FILE}.tmp"

cleanup() {
  rm -f "$TMP_FILE"
}
trap cleanup EXIT

echo "Iniciando backup do banco '${POSTGRES_DB}'..."
docker compose -f "$COMPOSE_FILE" exec -T postgres \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists \
  | gzip -9 > "$TMP_FILE"

if [[ ! -s "$TMP_FILE" ]]; then
  echo "Erro: o arquivo de backup gerado está vazio." >&2
  exit 1
fi

chmod 600 "$TMP_FILE"
mv "$TMP_FILE" "$FINAL_FILE"

echo "Backup concluído: ${FINAL_FILE}"

find "$BACKUP_DIR" -maxdepth 1 -type f -name 'aeronautica_*.sql.gz' -mtime +"$BACKUP_RETENTION_DAYS" -delete
echo "Retenção aplicada: backups com mais de ${BACKUP_RETENTION_DAYS} dias removidos."
