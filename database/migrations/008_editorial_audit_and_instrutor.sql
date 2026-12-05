-- Migração idempotente: Auditoria editorial de questões e perfil INSTRUTOR

ALTER TABLE public.questoes
    ADD COLUMN IF NOT EXISTS created_by UUID NULL REFERENCES public.usuarios(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS updated_by UUID NULL REFERENCES public.usuarios(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NULL;

UPDATE public.questoes
SET updated_at = COALESCE(updated_at, atualizado_em)
WHERE updated_at IS NULL;

ALTER TABLE public.usuarios
    DROP CONSTRAINT IF EXISTS usuarios_perfil_check;

ALTER TABLE public.usuarios
    ADD CONSTRAINT usuarios_perfil_check CHECK (perfil IN ('ALUNO', 'INSTRUTOR', 'ADMIN'));
