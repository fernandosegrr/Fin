ALTER TABLE public.cuentas_financieras
  ADD COLUMN IF NOT EXISTS rendimiento_automatico boolean NOT NULL DEFAULT true;
