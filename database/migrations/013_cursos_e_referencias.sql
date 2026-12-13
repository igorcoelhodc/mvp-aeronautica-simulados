-- Migration 013: Cursos (Bancas ANAC, Ground School e Operacional) + Referência da Questão

CREATE TABLE IF NOT EXISTS public.cursos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo VARCHAR(32) NOT NULL
        CONSTRAINT cursos_tipo_check
        CHECK (tipo IN ('BANCA_ANAC', 'GROUND_SCHOOL', 'OPERACIONAL')),
    codigo VARCHAR(32) NOT NULL UNIQUE,
    nome VARCHAR(120) NOT NULL,
    descricao TEXT NOT NULL DEFAULT '',
    fabricante VARCHAR(80) NOT NULL DEFAULT '',
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    ordem INT NOT NULL DEFAULT 0,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cursos_ativo_ordem
    ON public.cursos (ativo, tipo, ordem, nome);

ALTER TABLE public.categorias
    ADD COLUMN IF NOT EXISTS curso_id UUID REFERENCES public.cursos(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_categorias_curso_id
    ON public.categorias (curso_id);

ALTER TABLE public.questoes
    ADD COLUMN IF NOT EXISTS referencia VARCHAR(160) NOT NULL DEFAULT '';

-- Migração segura: cria curso inicial padrão e vincula categorias existentes sem curso_id
INSERT INTO public.cursos (tipo, codigo, nome, descricao, fabricante, ativo, ordem)
VALUES (
    'GROUND_SCHOOL',
    'GS-PADRAO',
    'Ground School — Aeronave',
    'Acervo inicial de matérias e módulos técnicos.',
    'ANAC / Padrão',
    TRUE,
    1
)
ON CONFLICT (codigo) DO NOTHING;

UPDATE public.categorias c
SET curso_id = cur.id
FROM public.cursos cur
WHERE cur.codigo = 'GS-PADRAO'
  AND c.curso_id IS NULL;
