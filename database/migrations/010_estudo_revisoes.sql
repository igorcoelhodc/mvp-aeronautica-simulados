-- Migration 010: Persistência de autoavaliações de flashcards (Active Recall) por usuário e questão

CREATE TABLE IF NOT EXISTS public.estudo_revisoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    questao_id UUID NOT NULL REFERENCES public.questoes(id) ON DELETE CASCADE,
    ultimo_resultado VARCHAR(16) NOT NULL
        CONSTRAINT estudo_revisoes_ultimo_resultado_check
        CHECK (ultimo_resultado IN ('erro', 'dificil', 'dominei')),
    total_revisoes INT NOT NULL DEFAULT 1
        CONSTRAINT estudo_revisoes_total_revisoes_check
        CHECK (total_revisoes >= 1),
    acertos_seguidos INT NOT NULL DEFAULT 0
        CONSTRAINT estudo_revisoes_acertos_seguidos_check
        CHECK (acertos_seguidos >= 0),
    revisado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_estudo_revisoes_usuario_questao
    ON public.estudo_revisoes (usuario_id, questao_id);

CREATE INDEX IF NOT EXISTS idx_estudo_revisoes_usuario_revisado_em
    ON public.estudo_revisoes (usuario_id, revisado_em DESC);
