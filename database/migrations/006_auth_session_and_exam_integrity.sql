-- Migração idempotente: Sessão segura (token_version) e integridade do simulado (expira_em + unicidade ativa)

ALTER TABLE public.usuarios
    ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.simulados
    ADD COLUMN IF NOT EXISTS expira_em TIMESTAMPTZ;

UPDATE public.simulados
SET expira_em = iniciado_em + make_interval(mins => tempo_limite_minutos) + INTERVAL '30 seconds'
WHERE expira_em IS NULL;

-- Finaliza eventuais simulados duplicados antigos em EM_ANDAMENTO, mantendo apenas o mais recente por usuário
WITH ranked AS (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY usuario_id ORDER BY iniciado_em DESC, id DESC) AS rn
    FROM public.simulados
    WHERE status = 'EM_ANDAMENTO'
)
UPDATE public.simulados s
SET status = 'FINALIZADO',
    finalizado_em = COALESCE(s.finalizado_em, NOW()),
    acertos = COALESCE(s.acertos, 0),
    nota_percentual = COALESCE(s.nota_percentual, 0),
    aprovado = COALESCE(s.aprovado, FALSE)
FROM ranked r
WHERE s.id = r.id
  AND r.rn > 1;

-- Garante no máximo 1 simulado EM_ANDAMENTO por aluno mesmo sob concorrência
CREATE UNIQUE INDEX IF NOT EXISTS idx_simulados_unico_ativo_usuario
    ON public.simulados (usuario_id)
    WHERE status = 'EM_ANDAMENTO';
