-- Migração idempotente: Registro de aceite dos Termos de Uso e Política de Privacidade (LGPD)

ALTER TABLE public.usuarios
    ADD COLUMN IF NOT EXISTS termos_aceitos_em TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS termos_versao VARCHAR(32);
