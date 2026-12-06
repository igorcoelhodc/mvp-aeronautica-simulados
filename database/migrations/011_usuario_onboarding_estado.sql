-- Migration 011: Estado multi-dispositivo de novidades e tours contextuais por usuário

ALTER TABLE public.usuarios
  ADD COLUMN IF NOT EXISTS onboarding_estado JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'usuarios_onboarding_estado_object_check'
      AND conrelid = 'public.usuarios'::regclass
  ) THEN
    ALTER TABLE public.usuarios
      ADD CONSTRAINT usuarios_onboarding_estado_object_check
      CHECK (jsonb_typeof(onboarding_estado) = 'object');
  END IF;
END
$$;
