-- Migration 009: Preferência de tema visual multi-dispositivo por usuário

ALTER TABLE public.usuarios
  ADD COLUMN IF NOT EXISTS tema_preferido VARCHAR(32) NOT NULL DEFAULT 'padrao';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'usuarios_tema_preferido_check'
      AND conrelid = 'public.usuarios'::regclass
  ) THEN
    ALTER TABLE public.usuarios
      ADD CONSTRAINT usuarios_tema_preferido_check
      CHECK (tema_preferido IN ('padrao', 'radar', 'noturna', 'fumaca', 'patrouille'));
  END IF;
END
$$;
