-- Migration 014: Decks Autorais, Compartilhamento por Link, Vitrine Comunitária e Moderação

-- 1. Evolução retrocompatível de public.estudo_decks
ALTER TABLE public.estudo_decks
    ADD COLUMN IF NOT EXISTS tipo VARCHAR(16) NOT NULL DEFAULT 'FILTRO',
    ADD COLUMN IF NOT EXISTS descricao VARCHAR(280) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS curso_id UUID NULL REFERENCES public.cursos(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS visibilidade VARCHAR(16) NOT NULL DEFAULT 'PRIVADO',
    ADD COLUMN IF NOT EXISTS share_code VARCHAR(16) NULL,
    ADD COLUMN IF NOT EXISTS status_moderacao VARCHAR(16) NOT NULL DEFAULT 'ATIVO',
    ADD COLUMN IF NOT EXISTS preco_centavos INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS salvos_count INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS origem_deck_id UUID NULL REFERENCES public.estudo_decks(id) ON DELETE SET NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'estudo_decks_tipo_check') THEN
        ALTER TABLE public.estudo_decks
            ADD CONSTRAINT estudo_decks_tipo_check CHECK (tipo IN ('FILTRO', 'AUTORAL'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'estudo_decks_visibilidade_check') THEN
        ALTER TABLE public.estudo_decks
            ADD CONSTRAINT estudo_decks_visibilidade_check CHECK (visibilidade IN ('PRIVADO', 'LINK', 'PUBLICO'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'estudo_decks_status_moderacao_check') THEN
        ALTER TABLE public.estudo_decks
            ADD CONSTRAINT estudo_decks_status_moderacao_check CHECK (status_moderacao IN ('ATIVO', 'PENDENTE', 'OCULTO'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'estudo_decks_preco_centavos_check') THEN
        ALTER TABLE public.estudo_decks
            ADD CONSTRAINT estudo_decks_preco_centavos_check CHECK (preco_centavos >= 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'estudo_decks_salvos_count_check') THEN
        ALTER TABLE public.estudo_decks
            ADD CONSTRAINT estudo_decks_salvos_count_check CHECK (salvos_count >= 0);
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_estudo_decks_share_code
    ON public.estudo_decks (share_code)
    WHERE share_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_estudo_decks_curso_id
    ON public.estudo_decks (curso_id);

CREATE INDEX IF NOT EXISTS idx_estudo_decks_usuario_tipo
    ON public.estudo_decks (usuario_id, tipo, atualizado_em DESC);

CREATE INDEX IF NOT EXISTS idx_estudo_decks_comunidade
    ON public.estudo_decks (curso_id, salvos_count DESC, atualizado_em DESC)
    WHERE visibilidade = 'PUBLICO' AND status_moderacao = 'ATIVO';

-- 2. Cartas próprias de decks AUTORAL
CREATE TABLE IF NOT EXISTS public.estudo_deck_cartas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deck_id UUID NOT NULL REFERENCES public.estudo_decks(id) ON DELETE CASCADE,
    frente VARCHAR(500) NOT NULL
        CONSTRAINT estudo_deck_cartas_frente_check
        CHECK (CHAR_LENGTH(BTRIM(frente)) BETWEEN 1 AND 500),
    verso VARCHAR(1000) NOT NULL
        CONSTRAINT estudo_deck_cartas_verso_check
        CHECK (CHAR_LENGTH(BTRIM(verso)) BETWEEN 1 AND 1000),
    referencia VARCHAR(160) NOT NULL DEFAULT '',
    ordem INT NOT NULL DEFAULT 0
        CONSTRAINT estudo_deck_cartas_ordem_check
        CHECK (ordem >= 0),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_estudo_deck_cartas_deck_ordem
    ON public.estudo_deck_cartas (deck_id, ordem, criado_em);

-- 3. Acessos / salvamentos de decks de terceiros (base futura para marketplace/licenças)
CREATE TABLE IF NOT EXISTS public.estudo_deck_acessos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deck_id UUID NOT NULL REFERENCES public.estudo_decks(id) ON DELETE CASCADE,
    usuario_id UUID NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    tipo_acesso VARCHAR(16) NOT NULL DEFAULT 'GRATUITO'
        CONSTRAINT estudo_deck_acessos_tipo_check
        CHECK (tipo_acesso IN ('GRATUITO', 'COMPRA', 'CORTESIA')),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_estudo_deck_acessos_deck_usuario
    ON public.estudo_deck_acessos (deck_id, usuario_id);

CREATE INDEX IF NOT EXISTS idx_estudo_deck_acessos_usuario_id
    ON public.estudo_deck_acessos (usuario_id, criado_em DESC);

-- 4. Progresso individual (Active Recall) em cartas autorais
CREATE TABLE IF NOT EXISTS public.estudo_deck_progresso_autoral (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    carta_id UUID NOT NULL REFERENCES public.estudo_deck_cartas(id) ON DELETE CASCADE,
    ultimo_resultado VARCHAR(16) NOT NULL
        CONSTRAINT estudo_deck_progresso_autoral_res_check
        CHECK (ultimo_resultado IN ('erro', 'dificil', 'dominei')),
    total_revisoes INT NOT NULL DEFAULT 1
        CONSTRAINT estudo_deck_progresso_autoral_total_check
        CHECK (total_revisoes >= 1),
    acertos_seguidos INT NOT NULL DEFAULT 0
        CONSTRAINT estudo_deck_progresso_autoral_streak_check
        CHECK (acertos_seguidos >= 0),
    revisado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_estudo_deck_progresso_autoral_usuario_carta
    ON public.estudo_deck_progresso_autoral (usuario_id, carta_id);

CREATE INDEX IF NOT EXISTS idx_estudo_deck_progresso_autoral_usuario_id
    ON public.estudo_deck_progresso_autoral (usuario_id, revisado_em DESC);

-- 5. Denúncias de decks compartilhados / comunitários
CREATE TABLE IF NOT EXISTS public.estudo_deck_denuncias (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deck_id UUID NOT NULL REFERENCES public.estudo_decks(id) ON DELETE CASCADE,
    usuario_id UUID NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    motivo VARCHAR(32) NOT NULL
        CONSTRAINT estudo_deck_denuncias_motivo_check
        CHECK (motivo IN ('erro_tecnico', 'conteudo_inadequado', 'direitos_autorais', 'spam')),
    detalhe VARCHAR(280) NOT NULL DEFAULT '',
    status VARCHAR(16) NOT NULL DEFAULT 'ABERTA'
        CONSTRAINT estudo_deck_denuncias_status_check
        CHECK (status IN ('ABERTA', 'REVISADA', 'DESCARTADA')),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_estudo_deck_denuncias_deck_usuario
    ON public.estudo_deck_denuncias (deck_id, usuario_id);

CREATE INDEX IF NOT EXISTS idx_estudo_deck_denuncias_status
    ON public.estudo_deck_denuncias (status, criado_em DESC);
