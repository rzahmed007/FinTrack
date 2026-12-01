-- ============================================================================
-- Non-destructive patch for Supabase Cloud (`pgcrypto` in `extensions` schema)
-- Updates ONLY function search_path attributes; does NOT alter or recreate
-- tables, views, triggers, RLS policies, or existing data.
-- ============================================================================

ALTER FUNCTION public.record_emi_payment(
  UUID,
  TEXT,
  DATE,
  BIGINT,
  TEXT,
  public.payment_method_enum,
  TEXT
) SET search_path = public, extensions, pg_temp;

ALTER FUNCTION public.create_emi_and_record_first_payment(
  TEXT,
  TEXT,
  UUID,
  BIGINT,
  TEXT,
  DATE,
  INTEGER,
  BIGINT,
  INTEGER,
  SMALLINT,
  TEXT,
  public.payment_method_enum,
  TEXT
) SET search_path = public, extensions, pg_temp;

ALTER FUNCTION public.archive_emi_plan(UUID)
  SET search_path = public, extensions, pg_temp;

ALTER FUNCTION public.import_legacy_financial_data(JSONB, TEXT, BOOLEAN)
  SET search_path = public, extensions, pg_temp;
