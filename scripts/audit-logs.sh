#!/usr/bin/env bash
set -euo pipefail

WINDOW="${WINDOW:-24h}"
CONTAINER="${BACKEND_CONTAINER:-aeronautica_backend_prod}"

if ! command -v docker >/dev/null 2>&1; then
  echo "Erro: comando 'docker' não encontrado." >&2
  exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "Erro: comando 'python3' não encontrado." >&2
  exit 1
fi

if ! docker inspect "$CONTAINER" >/dev/null 2>&1; then
  if docker inspect aeronautica_backend_dev >/dev/null 2>&1; then
    CONTAINER="aeronautica_backend_dev"
  else
    echo "Erro: container '$CONTAINER' não encontrado." >&2
    exit 1
  fi
fi

echo "=== Auditoria de Segurança & Erros ($CONTAINER | janela: $WINDOW) ==="

docker logs --since "$WINDOW" "$CONTAINER" 2>&1 | python3 - <<'PY'
import json
import sys
from collections import Counter

security_events = Counter()
suspicious_ips = Counter()
errors_5xx = []

for raw_line in sys.stdin:
    line = raw_line.strip()
    if not line.startswith("{"):
        continue
    try:
        entry = json.loads(line)
    except json.JSONDecodeError:
        continue

    log_type = entry.get("log_type")
    if log_type == "security_event":
        ev = entry.get("event") or "unknown"
        security_events[ev] += 1
        ip = entry.get("client_ip")
        if ip:
            suspicious_ips[ip] += 1
    elif log_type == "http_access":
        status = entry.get("status")
        if isinstance(status, (int, float)):
            status = int(status)
            if status in (401, 403, 429):
                ip = entry.get("client_ip")
                if ip:
                    suspicious_ips[ip] += 1
            elif status >= 500:
                errors_5xx.append({
                    "time": entry.get("time", ""),
                    "status": status,
                    "method": entry.get("method", ""),
                    "path": entry.get("path", ""),
                    "request_id": entry.get("request_id", ""),
                })

print("\n1) Eventos de segurança (security_event):")
if not security_events:
    print("  (nenhum evento registrado na janela)")
else:
    for ev, count in security_events.most_common():
        print(f"  - {ev}: {count}")

print("\n2) Top 10 IPs com respostas 401/403/429:")
if not suspicious_ips:
    print("  (nenhum IP com 401/403/429 na janela)")
else:
    for ip, count in suspicious_ips.most_common(10):
        print(f"  - {ip}: {count}")

print("\n3) Últimos erros 5xx (até 20 mais recentes):")
if not errors_5xx:
    print("  (nenhum erro 5xx na janela)")
else:
    for err in errors_5xx[-20:]:
        print(f"  - [{err['time']}] {err['status']} {err['method']} {err['path']} (request_id={err['request_id']})")
PY
