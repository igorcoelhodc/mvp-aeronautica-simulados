-- Migration 012: Persistência de decks de estudo salvos (até 2 por usuário)

CREATE TABLE IF NOT EXISTS public.estudo_decks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    nome VARCHAR(60) NOT NULL
        CONSTRAINT estudo_decks_nome_check
        CHECK (CHAR_LENGTH(BTRIM(nome)) BETWEEN 1 AND 60),
    filtros JSONB NOT NULL DEFAULT '{}'::jsonb,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_estudo_decks_usuario_criado
    ON public.estudo_decks (usuario_id, criado_em DESC);
