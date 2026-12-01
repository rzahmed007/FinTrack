-- ============================================================================
-- 003_database_functions.sql
-- FinTrack Triggers, Auth Seeding, Backfill & Atomic RPC Functions
-- Execution Order: 3 of 4 (Run immediately after 002_security_policies.sql)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Trigger: Maintain updated_at timestamp
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_user_settings_updated_at ON public.user_settings;
CREATE TRIGGER trg_user_settings_updated_at
  BEFORE UPDATE ON public.user_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_categories_updated_at ON public.categories;
CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_emi_plans_updated_at ON public.emi_plans;
CREATE TRIGGER trg_emi_plans_updated_at
  BEFORE UPDATE ON public.emi_plans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_transactions_updated_at ON public.transactions;
CREATE TRIGGER trg_transactions_updated_at
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_emi_installments_updated_at ON public.emi_installments;
CREATE TRIGGER trg_emi_installments_updated_at
  BEFORE UPDATE ON public.emi_installments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Trigger: Protect Category Integrity (Prevent type changes on referenced categories)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_category_mutations()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Category ownership cannot be reassigned';
    END IF;

    IF NEW.type IS DISTINCT FROM OLD.type THEN
      IF EXISTS (SELECT 1 FROM public.transactions t WHERE t.category_id = OLD.id)
         OR EXISTS (SELECT 1 FROM public.emi_plans ep WHERE ep.category_id = OLD.id) THEN
        RAISE EXCEPTION 'Cannot change category type while referenced by existing transactions or EMI plans';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM public.transactions t WHERE t.category_id = OLD.id)
       OR EXISTS (SELECT 1 FROM public.emi_plans ep WHERE ep.category_id = OLD.id) THEN
      RAISE EXCEPTION 'Cannot delete category with historical transactions or EMI plans; archive it instead (is_archived = true)';
    END IF;
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_categories_guard ON public.categories;
CREATE TRIGGER trg_categories_guard
  BEFORE UPDATE OR DELETE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.guard_category_mutations();

-- ----------------------------------------------------------------------------
-- 3. Trigger: Defense-in-depth Guard for EMI-linked Transactions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_transaction_emi_mutations()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_in_rpc BOOLEAN := current_setting('app.emi_rpc_context', true) = 'true';
BEGIN
  IF v_in_rpc THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.emi_plan_id IS NOT NULL OR NEW.emi_installment_key IS NOT NULL THEN
      RAISE EXCEPTION 'EMI transactions must be created through record_emi_payment or create_emi_and_record_first_payment';
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.emi_plan_id IS NOT NULL OR OLD.emi_installment_key IS NOT NULL
       OR NEW.emi_plan_id IS NOT NULL OR NEW.emi_installment_key IS NOT NULL THEN
      RAISE EXCEPTION 'EMI transactions must be modified through update_emi_payment';
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.emi_plan_id IS NOT NULL OR OLD.emi_installment_key IS NOT NULL THEN
      RAISE EXCEPTION 'EMI transactions must be reversed through reverse_emi_payment';
    END IF;
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_emi_guard ON public.transactions;
CREATE TRIGGER trg_transactions_emi_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.guard_transaction_emi_mutations();

-- ----------------------------------------------------------------------------
-- 4. Internal Category Seeding Helper (Restricted: NEVER callable directly by users)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.seed_default_categories_internal(p_user_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_inserted INTEGER := 0;
BEGIN
  -- If an archived default exists with the same slug, un-archive it; otherwise insert if missing
  UPDATE public.categories c
  SET is_archived = false
  WHERE c.user_id = p_user_id
    AND c.is_default = true
    AND c.is_archived = true
    AND c.slug IN (
      'salary', 'parent_support', 'relatives', 'friends', 'freelance', 'bonus', 'other_income',
      'parents', 'dad', 'brother_madrasa', 'petrol', 'food', 'games',
      'mobile_recharge', 'shopping', 'medical', 'other_expenses'
    );

  WITH seed(slug, name, type, expense_group, icon, sort_order) AS (
    VALUES
      ('salary',          'Salary',             'income',  NULL,       'Briefcase',      1),
      ('parent_support',  'Extra from Parents', 'income',  NULL,       'HeartHandshake', 2),
      ('relatives',       'Relatives',          'income',  NULL,       'Users',          3),
      ('friends',         'Friends',            'income',  NULL,       'UserCheck',      4),
      ('freelance',       'Freelance Income',   'income',  NULL,       'Laptop',         5),
      ('bonus',           'Bonus / Gift',       'income',  NULL,       'Gift',           6),
      ('other_income',    'Other Income',       'income',  NULL,       'PlusCircle',     7),
      ('parents',         'Parents',            'expense', 'fixed',    'Users',          2),
      ('dad',             'Dad',                'expense', 'fixed',    'UserCheck',      3),
      ('brother_madrasa', 'Brother''s Madrasa', 'expense', 'fixed',    'BookOpen',       4),
      ('petrol',          'Petrol',             'expense', 'variable', 'Fuel',           5),
      ('food',            'Food',               'expense', 'variable', 'Utensils',       6),
      ('games',           'Games',              'expense', 'variable', 'Gamepad2',       7),
      ('mobile_recharge', 'Mobile Recharge',    'expense', 'variable', 'Smartphone',     8),
      ('shopping',        'Shopping',           'expense', 'variable', 'ShoppingBag',    9),
      ('medical',         'Medical',            'expense', 'variable', 'Stethoscope',   10),
      ('other_expenses',  'Other Expenses',     'expense', 'variable', 'Receipt',       11)
  )
  INSERT INTO public.categories (
    user_id, slug, name, type, expense_group, icon, is_default, is_archived, sort_order
  )
  SELECT
    p_user_id, s.slug, s.name, s.type, s.expense_group, s.icon, true, false, s.sort_order
  FROM seed s
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.categories existing
    WHERE existing.user_id = p_user_id
      AND (existing.slug = s.slug OR lower(trim(existing.name)) = lower(trim(s.name)))
  );

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.seed_default_categories_internal(UUID) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. Auth Signup Trigger & Backfill for Pre-Existing Supabase Auth Users
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_name TEXT;
BEGIN
  v_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'FinTrack User'
  );

  INSERT INTO public.profiles (id, display_name, email)
  VALUES (NEW.id, left(v_name, 80), COALESCE(NULLIF(trim(NEW.email), ''), NEW.id::text || '@local.invalid'))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_settings (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  PERFORM public.seed_default_categories_internal(NEW.id);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Idempotent Backfill for existing auth.users created before this trigger existed
DO $$
DECLARE
  v_user RECORD;
BEGIN
  FOR v_user IN
    SELECT u.id, u.email, u.raw_user_meta_data
    FROM auth.users u
  LOOP
    INSERT INTO public.profiles (id, display_name, email)
    VALUES (
      v_user.id,
      left(
        COALESCE(
          NULLIF(trim(v_user.raw_user_meta_data ->> 'display_name'), ''),
          NULLIF(trim(v_user.raw_user_meta_data ->> 'name'), ''),
          NULLIF(split_part(COALESCE(v_user.email, ''), '@', 1), ''),
          'FinTrack User'
        ),
        80
      ),
      COALESCE(NULLIF(trim(v_user.email), ''), v_user.id::text || '@local.invalid')
    )
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.user_settings (user_id)
    VALUES (v_user.id)
    ON CONFLICT (user_id) DO NOTHING;

    PERFORM public.seed_default_categories_internal(v_user.id);
  END LOOP;
END
$$;

-- ----------------------------------------------------------------------------
-- 6. RPC: User Profile Initialization (Self-Scoped, Idempotent)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.initialize_user_profile()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_email TEXT;
  v_meta JSONB;
  v_name TEXT;
  v_profile public.profiles%ROWTYPE;
  v_settings public.user_settings%ROWTYPE;
  v_seeded INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT u.email, u.raw_user_meta_data
  INTO v_email, v_meta
  FROM auth.users u
  WHERE u.id = v_user_id;

  v_name := COALESCE(
    NULLIF(trim(v_meta ->> 'display_name'), ''),
    NULLIF(trim(v_meta ->> 'name'), ''),
    NULLIF(split_part(COALESCE(v_email, ''), '@', 1), ''),
    'FinTrack User'
  );

  INSERT INTO public.profiles (id, display_name, email)
  VALUES (
    v_user_id,
    left(v_name, 80),
    COALESCE(NULLIF(trim(v_email), ''), v_user_id::text || '@local.invalid')
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_settings (user_id)
  VALUES (v_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  v_seeded := public.seed_default_categories_internal(v_user_id);

  SELECT * INTO v_profile FROM public.profiles p WHERE p.id = v_user_id;
  SELECT * INTO v_settings FROM public.user_settings s WHERE s.user_id = v_user_id;

  RETURN jsonb_build_object(
    'profile', to_jsonb(v_profile),
    'settings', to_jsonb(v_settings),
    'seeded_categories', v_seeded
  );
END;
$$;

REVOKE ALL ON FUNCTION public.initialize_user_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.initialize_user_profile() TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. RPC: Restore Default Categories (Self-Scoped)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.restore_default_categories()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_restored_count INTEGER;
  v_categories JSONB;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_restored_count := public.seed_default_categories_internal(v_user_id);

  SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.sort_order, c.name), '[]'::jsonb)
  INTO v_categories
  FROM public.categories c
  WHERE c.user_id = v_user_id AND c.is_archived = false;

  RETURN jsonb_build_object(
    'inserted_count', v_restored_count,
    'categories', v_categories
  );
END;
$$;

REVOKE ALL ON FUNCTION public.restore_default_categories() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_default_categories() TO authenticated;

-- ----------------------------------------------------------------------------
-- 8. RPC: Record EMI Payment (Atomic, Retry-Safe, Monotonic Numbering)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_emi_payment(
  p_emi_plan_id UUID,
  p_installment_key TEXT,
  p_paid_date DATE,
  p_amount_paise BIGINT DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_payment_method public.payment_method_enum DEFAULT 'upi',
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_plan public.emi_plans%ROWTYPE;
  v_existing_tx public.transactions%ROWTYPE;
  v_existing_inst public.emi_installments%ROWTYPE;
  v_paid_count INTEGER;
  v_next_number INTEGER;
  v_amount BIGINT;
  v_clean_note TEXT;
  v_tx_note TEXT;
  v_tx public.transactions%ROWTYPE;
  v_inst public.emi_installments%ROWTYPE;
  v_clean_idem TEXT := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  v_prev_ctx TEXT := COALESCE(current_setting('app.emi_rpc_context', true), 'false');
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_installment_key IS NULL
     OR p_installment_key !~ '^([0-9]{4}-(0[1-9]|1[0-2])|inst-[1-9][0-9]*)$' THEN
    RAISE EXCEPTION 'Invalid installment key "%". Expected YYYY-MM or inst-N.', COALESCE(p_installment_key, 'NULL');
  END IF;

  -- Lock plan exclusively for this transaction to prevent race conditions
  SELECT * INTO v_plan
  FROM public.emi_plans ep
  WHERE ep.id = p_emi_plan_id AND ep.user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'EMI plan not found';
  END IF;

  -- Retry safety #1: match by explicit client idempotency_key
  IF v_clean_idem IS NOT NULL THEN
    SELECT * INTO v_existing_tx
    FROM public.transactions t
    WHERE t.user_id = v_user_id AND t.idempotency_key = v_clean_idem;

    IF FOUND THEN
      SELECT * INTO v_existing_inst
      FROM public.emi_installments ei
      WHERE ei.transaction_id = v_existing_tx.id AND ei.user_id = v_user_id;

      RETURN jsonb_build_object(
        'idempotent_replay', true,
        'emi_plan', to_jsonb(v_plan),
        'transaction', to_jsonb(v_existing_tx),
        'installment', to_jsonb(v_existing_inst)
      );
    END IF;
  END IF;

  -- Check duplicate installment_key before inserting
  SELECT * INTO v_existing_inst
  FROM public.emi_installments ei
  WHERE ei.emi_plan_id = v_plan.id AND ei.installment_key = p_installment_key;

  IF FOUND THEN
    RAISE EXCEPTION 'Installment "%" for EMI "%" has already been paid', p_installment_key, v_plan.name
      USING ERRCODE = '23505';
  END IF;

  IF v_plan.status <> 'active' THEN
    RAISE EXCEPTION 'Cannot record payment for EMI plan in status "%"', v_plan.status;
  END IF;

  SELECT COUNT(*), COALESCE(MAX(ei.installment_number), 0) + 1
  INTO v_paid_count, v_next_number
  FROM public.emi_installments ei
  WHERE ei.emi_plan_id = v_plan.id;

  IF v_plan.total_installments IS NOT NULL AND v_paid_count >= v_plan.total_installments THEN
    RAISE EXCEPTION 'All % installments for "%" are already paid', v_plan.total_installments, v_plan.name;
  END IF;

  v_amount := COALESCE(p_amount_paise, v_plan.monthly_installment_paise);
  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero paise';
  END IF;

  v_clean_note := NULLIF(left(trim(COALESCE(p_note, '')), 160), '');
  v_tx_note := COALESCE(
    v_clean_note,
    left(v_plan.name || ' (' || v_plan.emi_category || ') • ' || p_installment_key, 160)
  );

  PERFORM set_config('app.emi_rpc_context', 'true', true);

  INSERT INTO public.transactions (
    user_id, category_id, emi_plan_id, emi_installment_key,
    type, amount_paise, transaction_date, note, payment_method,
    status, is_internal_transfer, idempotency_key
  )
  VALUES (
    v_user_id, v_plan.category_id, v_plan.id, p_installment_key,
    'expense', v_amount, p_paid_date, v_tx_note, p_payment_method,
    'completed', false, v_clean_idem
  )
  RETURNING * INTO v_tx;

  INSERT INTO public.emi_installments (
    user_id, emi_plan_id, transaction_id, installment_key, installment_number,
    amount_paise, paid_date, note
  )
  VALUES (
    v_user_id, v_plan.id, v_tx.id, p_installment_key, v_next_number,
    v_amount, p_paid_date, v_clean_note
  )
  RETURNING * INTO v_inst;

  IF v_plan.total_installments IS NOT NULL AND (v_paid_count + 1) >= v_plan.total_installments THEN
    UPDATE public.emi_plans ep
    SET status = 'completed'
    WHERE ep.id = v_plan.id
    RETURNING * INTO v_plan;
  END IF;

  PERFORM set_config('app.emi_rpc_context', v_prev_ctx, true);

  RETURN jsonb_build_object(
    'idempotent_replay', false,
    'emi_plan', to_jsonb(v_plan),
    'transaction', to_jsonb(v_tx),
    'installment', to_jsonb(v_inst)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_emi_payment(UUID, TEXT, DATE, BIGINT, TEXT, public.payment_method_enum, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_emi_payment(UUID, TEXT, DATE, BIGINT, TEXT, public.payment_method_enum, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 9. RPC: Atomic Create EMI Plan + Record First Payment (Retry-Safe)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_emi_and_record_first_payment(
  p_name TEXT,
  p_emi_category TEXT,
  p_category_id UUID,
  p_monthly_installment_paise BIGINT,
  p_installment_key TEXT,
  p_paid_date DATE,
  p_total_installments INTEGER DEFAULT NULL,
  p_total_loan_paise BIGINT DEFAULT NULL,
  p_interest_rate_bps INTEGER DEFAULT NULL,
  p_due_day SMALLINT DEFAULT 5,
  p_note TEXT DEFAULT NULL,
  p_payment_method public.payment_method_enum DEFAULT 'upi',
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_clean_idem TEXT := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  v_plan public.emi_plans%ROWTYPE;
  v_tx public.transactions%ROWTYPE;
  v_inst public.emi_installments%ROWTYPE;
  v_pay_result JSONB;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.categories c
    WHERE c.id = p_category_id
      AND c.user_id = v_user_id
      AND c.type = 'expense'
      AND c.is_archived = false
  ) THEN
    RAISE EXCEPTION 'Valid non-archived expense category is required';
  END IF;

  -- Retry-safety check for plan creation
  IF v_clean_idem IS NOT NULL THEN
    SELECT * INTO v_plan
    FROM public.emi_plans ep
    WHERE ep.user_id = v_user_id AND ep.idempotency_key = v_clean_idem;

    IF FOUND THEN
      SELECT * INTO v_inst
      FROM public.emi_installments ei
      WHERE ei.emi_plan_id = v_plan.id
      ORDER BY ei.installment_number ASC
      LIMIT 1;

      SELECT * INTO v_tx
      FROM public.transactions t
      WHERE t.id = v_inst.transaction_id;

      RETURN jsonb_build_object(
        'idempotent_replay', true,
        'emi_plan', to_jsonb(v_plan),
        'transaction', to_jsonb(v_tx),
        'installment', to_jsonb(v_inst)
      );
    END IF;
  END IF;

  INSERT INTO public.emi_plans (
    user_id, category_id, category_type, name, emi_category,
    monthly_installment_paise, total_installments, total_loan_paise,
    interest_rate_bps, start_date, due_day, status, idempotency_key
  )
  VALUES (
    v_user_id,
    p_category_id,
    'expense',
    trim(p_name),
    COALESCE(NULLIF(trim(p_emi_category), ''), 'Other'),
    p_monthly_installment_paise,
    p_total_installments,
    p_total_loan_paise,
    p_interest_rate_bps,
    p_paid_date,
    COALESCE(p_due_day, 5),
    'active',
    v_clean_idem
  )
  RETURNING * INTO v_plan;

  v_pay_result := public.record_emi_payment(
    v_plan.id,
    p_installment_key,
    p_paid_date,
    p_monthly_installment_paise,
    p_note,
    p_payment_method,
    CASE WHEN v_clean_idem IS NOT NULL THEN v_clean_idem || ':inst1' ELSE NULL END
  );

  RETURN v_pay_result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_emi_and_record_first_payment(TEXT, TEXT, UUID, BIGINT, TEXT, DATE, INTEGER, BIGINT, INTEGER, SMALLINT, TEXT, public.payment_method_enum, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_emi_and_record_first_payment(TEXT, TEXT, UUID, BIGINT, TEXT, DATE, INTEGER, BIGINT, INTEGER, SMALLINT, TEXT, public.payment_method_enum, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 10. RPC: Atomic Update EMI Payment (Keeps transaction & installment synced)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_emi_payment(
  p_installment_id UUID,
  p_amount_paise BIGINT DEFAULT NULL,
  p_paid_date DATE DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_payment_method public.payment_method_enum DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_inst public.emi_installments%ROWTYPE;
  v_tx public.transactions%ROWTYPE;
  v_plan public.emi_plans%ROWTYPE;
  v_next_amount BIGINT;
  v_next_date DATE;
  v_next_note TEXT;
  v_next_tx_note TEXT;
  v_prev_ctx TEXT := COALESCE(current_setting('app.emi_rpc_context', true), 'false');
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_inst
  FROM public.emi_installments ei
  WHERE ei.id = p_installment_id AND ei.user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'EMI installment not found';
  END IF;

  SELECT * INTO v_plan
  FROM public.emi_plans ep
  WHERE ep.id = v_inst.emi_plan_id AND ep.user_id = v_user_id;

  SELECT * INTO v_tx
  FROM public.transactions t
  WHERE t.id = v_inst.transaction_id AND t.user_id = v_user_id
  FOR UPDATE;

  v_next_amount := COALESCE(p_amount_paise, v_inst.amount_paise);
  IF v_next_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be positive';
  END IF;

  v_next_date := COALESCE(p_paid_date, v_inst.paid_date);
  v_next_note := CASE
    WHEN p_note IS NULL THEN v_inst.note
    ELSE NULLIF(left(trim(p_note), 160), '')
  END;
  v_next_tx_note := COALESCE(
    v_next_note,
    left(v_plan.name || ' (' || v_plan.emi_category || ') • ' || v_inst.installment_key, 160)
  );

  PERFORM set_config('app.emi_rpc_context', 'true', true);

  UPDATE public.transactions t
  SET
    amount_paise = v_next_amount,
    transaction_date = v_next_date,
    note = v_next_tx_note,
    payment_method = COALESCE(p_payment_method, t.payment_method)
  WHERE t.id = v_tx.id
  RETURNING * INTO v_tx;

  UPDATE public.emi_installments ei
  SET
    amount_paise = v_next_amount,
    paid_date = v_next_date,
    note = v_next_note
  WHERE ei.id = v_inst.id
  RETURNING * INTO v_inst;

  PERFORM set_config('app.emi_rpc_context', v_prev_ctx, true);

  RETURN jsonb_build_object(
    'transaction', to_jsonb(v_tx),
    'installment', to_jsonb(v_inst)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_emi_payment(UUID, BIGINT, DATE, TEXT, public.payment_method_enum) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_emi_payment(UUID, BIGINT, DATE, TEXT, public.payment_method_enum) TO authenticated;

-- ----------------------------------------------------------------------------
-- 11. RPC: Atomic Reverse EMI Payment (Removes installment + paired tx, restores plan status)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reverse_emi_payment(
  p_installment_id UUID DEFAULT NULL,
  p_transaction_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_inst public.emi_installments%ROWTYPE;
  v_plan public.emi_plans%ROWTYPE;
  v_remaining_count INTEGER;
  v_prev_ctx TEXT := COALESCE(current_setting('app.emi_rpc_context', true), 'false');
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_installment_id IS NULL AND p_transaction_id IS NULL THEN
    RAISE EXCEPTION 'Provide either p_installment_id or p_transaction_id';
  END IF;

  SELECT * INTO v_inst
  FROM public.emi_installments ei
  WHERE ei.user_id = v_user_id
    AND (
      (p_installment_id IS NOT NULL AND ei.id = p_installment_id)
      OR (p_transaction_id IS NOT NULL AND ei.transaction_id = p_transaction_id)
    )
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'EMI installment record not found';
  END IF;

  SELECT * INTO v_plan
  FROM public.emi_plans ep
  WHERE ep.id = v_inst.emi_plan_id AND ep.user_id = v_user_id
  FOR UPDATE;

  PERFORM set_config('app.emi_rpc_context', 'true', true);

  -- Delete installment first, then transaction (deferred FK checks consistency on commit)
  DELETE FROM public.emi_installments ei WHERE ei.id = v_inst.id;
  DELETE FROM public.transactions t WHERE t.id = v_inst.transaction_id AND t.user_id = v_user_id;

  SELECT COUNT(*) INTO v_remaining_count
  FROM public.emi_installments ei
  WHERE ei.emi_plan_id = v_plan.id;

  IF v_plan.status = 'completed'
     AND (v_plan.total_installments IS NULL OR v_remaining_count < v_plan.total_installments) THEN
    UPDATE public.emi_plans ep
    SET status = 'active'
    WHERE ep.id = v_plan.id
    RETURNING * INTO v_plan;
  END IF;

  PERFORM set_config('app.emi_rpc_context', v_prev_ctx, true);

  RETURN jsonb_build_object(
    'reversed_installment_id', v_inst.id,
    'reversed_transaction_id', v_inst.transaction_id,
    'emi_plan', to_jsonb(v_plan),
    'remaining_paid_count', v_remaining_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reverse_emi_payment(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reverse_emi_payment(UUID, UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 12. RPC: Archive EMI Plan (Preserves all historical transactions & installments)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.archive_emi_plan(
  p_emi_plan_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_plan public.emi_plans%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.emi_plans ep
  SET status = 'archived'
  WHERE ep.id = p_emi_plan_id AND ep.user_id = v_user_id
  RETURNING * INTO v_plan;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'EMI plan not found';
  END IF;

  RETURN to_jsonb(v_plan);
END;
$$;

REVOKE ALL ON FUNCTION public.archive_emi_plan(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_emi_plan(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 13. RPC: Import Legacy Local Data (`fintrack_local_data_v2`) — Retry-Safe & Verified
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.import_legacy_financial_data(
  p_payload JSONB,
  p_idempotency_key TEXT,
  p_replace_opening_balance BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_clean_idem TEXT := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  v_cat JSONB;
  v_emi JSONB;
  v_tx JSONB;
  v_pay JSONB;
  v_cat_map JSONB := '{}'::jsonb;
  v_emi_map JSONB := '{}'::jsonb;
  v_tx_map JSONB := '{}'::jsonb;
  v_cat_uuid UUID;
  v_emi_uuid UUID;
  v_tx_uuid UUID;
  v_fallback_expense_cat UUID;
  v_fallback_income_cat UUID;
  v_slug TEXT;
  v_name TEXT;
  v_type TEXT;
  v_group TEXT;
  v_pm public.payment_method_enum;
  v_inst_key TEXT;
  v_next_num INTEGER;
  v_cnt_cat INTEGER := 0;
  v_cnt_emi INTEGER := 0;
  v_cnt_tx INTEGER := 0;
  v_cnt_inst INTEGER := 0;
  v_income_total BIGINT := 0;
  v_expense_total BIGINT := 0;
  v_summary JSONB;
  v_prev_ctx TEXT := COALESCE(current_setting('app.emi_rpc_context', true), 'false');
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF v_clean_idem IS NULL THEN
    RAISE EXCEPTION 'p_idempotency_key is required for retry-safe migration';
  END IF;

  PERFORM public.initialize_user_profile();

  SELECT * INTO v_profile
  FROM public.profiles p
  WHERE p.id = v_user_id
  FOR UPDATE;

  IF v_profile.last_legacy_import_key = v_clean_idem AND v_profile.last_legacy_import_summary IS NOT NULL THEN
    RETURN jsonb_build_object(
      'idempotent_replay', true,
      'summary', v_profile.last_legacy_import_summary
    );
  END IF;

  PERFORM set_config('app.emi_rpc_context', 'true', true);

  -- Optional opening balance & display name preservation
  IF p_replace_opening_balance AND (p_payload -> 'user') IS NOT NULL THEN
    UPDATE public.profiles p
    SET
      initial_opening_balance_paise = COALESCE(
        NULLIF(p_payload -> 'user' ->> 'initialOpeningBalancePaise', '')::BIGINT,
        p.initial_opening_balance_paise
      ),
      display_name = CASE
        WHEN p.display_name = 'FinTrack User'
             AND NULLIF(trim(COALESCE(p_payload -> 'user' ->> 'name', '')), '') IS NOT NULL
          THEN left(trim(p_payload -> 'user' ->> 'name'), 80)
        ELSE p.display_name
      END
    WHERE p.id = v_user_id;
  END IF;

  -- Map / insert categories (slug -> UUID)
  FOR v_cat IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload -> 'categories', '[]'::jsonb)) LOOP
    v_type := CASE WHEN (v_cat ->> 'type') = 'income' THEN 'income' ELSE 'expense' END;
    v_name := left(COALESCE(NULLIF(trim(v_cat ->> 'name'), ''), 'Custom'), 60);
    v_slug := regexp_replace(lower(COALESCE(NULLIF(trim(v_cat ->> 'id'), ''), v_name)), '[^a-z0-9_]+', '_', 'g');
    v_slug := left(trim(BOTH '_' FROM v_slug), 64);
    IF char_length(v_slug) < 2 THEN
      v_slug := 'cat_' || substr(md5(v_name || v_type), 1, 10);
    END IF;
    v_group := CASE
      WHEN v_type = 'income' THEN NULL
      WHEN (v_cat ->> 'expenseGroup') = 'fixed' THEN 'fixed'
      ELSE 'variable'
    END;

    SELECT c.id INTO v_cat_uuid
    FROM public.categories c
    WHERE c.user_id = v_user_id
      AND c.type = v_type
      AND (c.slug = v_slug OR lower(trim(c.name)) = lower(trim(v_name)))
    LIMIT 1;

    IF v_cat_uuid IS NULL THEN
      -- Ensure slug uniqueness even if user has same slug under opposite type
      IF EXISTS (SELECT 1 FROM public.categories c WHERE c.user_id = v_user_id AND c.slug = v_slug) THEN
        v_slug := left(v_slug, 52) || '_' || substr(md5(random()::text), 1, 6);
      END IF;
      INSERT INTO public.categories (user_id, slug, name, type, expense_group, icon, is_default, sort_order)
      VALUES (
        v_user_id,
        v_slug,
        v_name,
        v_type,
        v_group,
        COALESCE(NULLIF(trim(v_cat ->> 'icon'), ''), 'Tag'),
        COALESCE((v_cat ->> 'isDefault')::BOOLEAN, false),
        GREATEST(0, COALESCE((v_cat ->> 'sortOrder')::INTEGER, 0))
      )
      RETURNING id INTO v_cat_uuid;
      v_cnt_cat := v_cnt_cat + 1;
    ELSE
      UPDATE public.categories c SET is_archived = false WHERE c.id = v_cat_uuid AND c.is_archived = true;
    END IF;

    v_cat_map := jsonb_set(v_cat_map, ARRAY[v_cat ->> 'id'], to_jsonb(v_cat_uuid::text));
  END LOOP;

  SELECT c.id INTO v_fallback_expense_cat FROM public.categories c WHERE c.user_id = v_user_id AND c.slug = 'other_expenses' LIMIT 1;
  SELECT c.id INTO v_fallback_income_cat FROM public.categories c WHERE c.user_id = v_user_id AND c.slug = 'other_income' LIMIT 1;

  -- Map / insert EMI plans
  FOR v_emi IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload -> 'emis', '[]'::jsonb)) LOOP
    v_cat_uuid := COALESCE((v_cat_map ->> (v_emi ->> 'categoryId'))::UUID, v_fallback_expense_cat);
    -- Ensure category is expense type
    IF NOT EXISTS (SELECT 1 FROM public.categories c WHERE c.id = v_cat_uuid AND c.type = 'expense') THEN
      v_cat_uuid := v_fallback_expense_cat;
    END IF;

    INSERT INTO public.emi_plans (
      user_id, category_id, category_type, name, emi_category,
      monthly_installment_paise, total_installments, total_loan_paise,
      start_date, due_day, status
    )
    VALUES (
      v_user_id,
      v_cat_uuid,
      'expense',
      left(COALESCE(NULLIF(trim(v_emi ->> 'name'), ''), 'EMI Plan'), 100),
      left(COALESCE(NULLIF(trim(v_emi ->> 'emiCategory'), ''), 'Other'), 40),
      GREATEST(1, COALESCE((v_emi ->> 'monthlyInstallmentPaise')::BIGINT, 1)),
      CASE WHEN (v_emi ->> 'totalInstallments') ~ '^[0-9]+$' AND (v_emi ->> 'totalInstallments')::INTEGER > 0
           THEN (v_emi ->> 'totalInstallments')::INTEGER ELSE NULL END,
      CASE WHEN (v_emi ->> 'totalLoanPaise') ~ '^[0-9]+$' AND (v_emi ->> 'totalLoanPaise')::BIGINT > 0
           THEN (v_emi ->> 'totalLoanPaise')::BIGINT ELSE NULL END,
      COALESCE(NULLIF(v_emi ->> 'startDate', '')::DATE, (now() AT TIME ZONE 'Asia/Kolkata')::DATE),
      LEAST(28, GREATEST(1, COALESCE((v_emi ->> 'dueDay')::SMALLINT, 5))),
      CASE WHEN (v_emi ->> 'status') IN ('active', 'completed', 'paused', 'archived')
           THEN (v_emi ->> 'status') ELSE 'active' END
    )
    RETURNING id INTO v_emi_uuid;

    v_emi_map := jsonb_set(v_emi_map, ARRAY[v_emi ->> 'id'], to_jsonb(v_emi_uuid::text));
    v_cnt_emi := v_cnt_emi + 1;
  END LOOP;

  -- Map / insert transactions
  FOR v_tx IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload -> 'transactions', '[]'::jsonb)) LOOP
    IF COALESCE((v_tx ->> 'amountPaise')::BIGINT, 0) <= 0 THEN
      CONTINUE;
    END IF;

    v_type := CASE WHEN (v_tx ->> 'type') = 'income' THEN 'income' ELSE 'expense' END;
    v_cat_uuid := (v_cat_map ->> (v_tx ->> 'categoryId'))::UUID;
    IF v_cat_uuid IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.categories c WHERE c.id = v_cat_uuid AND c.user_id = v_user_id AND c.type = v_type
    ) THEN
      v_cat_uuid := CASE WHEN v_type = 'income' THEN v_fallback_income_cat ELSE v_fallback_expense_cat END;
    END IF;

    v_emi_uuid := CASE
      WHEN NULLIF(v_tx ->> 'emiId', '') IS NOT NULL AND v_type = 'expense'
        THEN (v_emi_map ->> (v_tx ->> 'emiId'))::UUID
      ELSE NULL
    END;

    v_inst_key := CASE
      WHEN v_emi_uuid IS NULL THEN NULL
      WHEN (v_tx ->> 'emiInstallmentKey') ~ '^([0-9]{4}-(0[1-9]|1[0-2])|inst-[1-9][0-9]*)$'
        THEN (v_tx ->> 'emiInstallmentKey')
      ELSE 'inst-' || (v_cnt_tx + 1)::text
    END;

    v_pm := CASE
      WHEN (v_tx ->> 'paymentMethod') IN ('upi', 'cash', 'debit_card', 'credit_card', 'bank_transfer')
        THEN (v_tx ->> 'paymentMethod')::public.payment_method_enum
      ELSE NULL
    END;

    BEGIN
      INSERT INTO public.transactions (
        user_id, category_id, emi_plan_id, emi_installment_key,
        type, amount_paise, transaction_date, note, payment_method,
        status, is_internal_transfer
      )
      VALUES (
        v_user_id,
        v_cat_uuid,
        v_emi_uuid,
        v_inst_key,
        v_type,
        (v_tx ->> 'amountPaise')::BIGINT,
        (v_tx ->> 'date')::DATE,
        NULLIF(left(trim(COALESCE(v_tx ->> 'note', '')), 160), ''),
        v_pm,
        'completed',
        CASE WHEN v_emi_uuid IS NOT NULL THEN false ELSE COALESCE((v_tx ->> 'isInternalTransfer')::BOOLEAN, false) END
      )
      RETURNING id INTO v_tx_uuid;

      v_tx_map := jsonb_set(v_tx_map, ARRAY[v_tx ->> 'id'], to_jsonb(v_tx_uuid::text));
      v_cnt_tx := v_cnt_tx + 1;
      IF COALESCE((v_tx ->> 'isInternalTransfer')::BOOLEAN, false) = false THEN
        IF v_type = 'income' THEN
          v_income_total := v_income_total + (v_tx ->> 'amountPaise')::BIGINT;
        ELSE
          v_expense_total := v_expense_total + (v_tx ->> 'amountPaise')::BIGINT;
        END IF;
      END IF;
    EXCEPTION WHEN unique_violation THEN
      -- Duplicate EMI installment key in legacy state: skip duplicate safely
      CONTINUE;
    END;
  END LOOP;

  -- Map / insert EMI installment records linked 1:1 to imported transactions
  FOR v_emi IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload -> 'emis', '[]'::jsonb)) LOOP
    v_emi_uuid := (v_emi_map ->> (v_emi ->> 'id'))::UUID;
    IF v_emi_uuid IS NULL THEN CONTINUE; END IF;

    FOR v_pay IN SELECT * FROM jsonb_array_elements(COALESCE(v_emi -> 'payments', '[]'::jsonb)) LOOP
      v_inst_key := CASE
        WHEN (v_pay ->> 'installmentKey') ~ '^([0-9]{4}-(0[1-9]|1[0-2])|inst-[1-9][0-9]*)$'
          THEN (v_pay ->> 'installmentKey')
        ELSE 'inst-' || GREATEST(1, COALESCE((v_pay ->> 'installmentNumber')::INTEGER, 1))::text
      END;

      v_tx_uuid := (v_tx_map ->> (v_pay ->> 'transactionId'))::UUID;
      IF v_tx_uuid IS NULL THEN
        -- Fallback lookup in case transaction existed with matching (emi_plan_id, installment_key)
        SELECT t.id INTO v_tx_uuid
        FROM public.transactions t
        WHERE t.emi_plan_id = v_emi_uuid AND t.emi_installment_key = v_inst_key
        LIMIT 1;
      END IF;

      -- Only record installment if a valid transaction exists and consistency matches
      IF v_tx_uuid IS NOT NULL THEN
        SELECT COALESCE(MAX(ei.installment_number), 0) + 1 INTO v_next_num
        FROM public.emi_installments ei WHERE ei.emi_plan_id = v_emi_uuid;

        INSERT INTO public.emi_installments (
          user_id, emi_plan_id, transaction_id, installment_key, installment_number,
          amount_paise, paid_date, note
        )
        SELECT
          t.user_id, t.emi_plan_id, t.id, t.emi_installment_key, v_next_num,
          t.amount_paise, t.transaction_date,
          NULLIF(left(trim(COALESCE(v_pay ->> 'note', '')), 160), '')
        FROM public.transactions t
        WHERE t.id = v_tx_uuid AND t.user_id = v_user_id AND t.emi_plan_id = v_emi_uuid
        ON CONFLICT (emi_plan_id, installment_key) DO NOTHING;

        IF FOUND THEN
          v_cnt_inst := v_cnt_inst + 1;
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  v_summary := jsonb_build_object(
    'categories_created', v_cnt_cat,
    'emi_plans_imported', v_cnt_emi,
    'transactions_imported', v_cnt_tx,
    'emi_installments_imported', v_cnt_inst,
    'imported_income_paise', v_income_total,
    'imported_expenses_paise', v_expense_total
  );

  UPDATE public.profiles p
  SET
    last_legacy_import_key = v_clean_idem,
    last_legacy_import_summary = v_summary
  WHERE p.id = v_user_id;

  PERFORM set_config('app.emi_rpc_context', v_prev_ctx, true);

  RETURN jsonb_build_object(
    'idempotent_replay', false,
    'summary', v_summary
  );
END;
$$;

REVOKE ALL ON FUNCTION public.import_legacy_financial_data(JSONB, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_legacy_financial_data(JSONB, TEXT, BOOLEAN) TO authenticated;

-- ----------------------------------------------------------------------------
-- 14. RPC: Clear User Financial Data (Atomic, Order-Safe, Optional Default Reseed)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.clear_user_financial_data(
  p_reseed_defaults BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_deleted_inst INTEGER;
  v_deleted_tx INTEGER;
  v_deleted_emi INTEGER;
  v_deleted_cat INTEGER;
  v_prev_ctx TEXT := COALESCE(current_setting('app.emi_rpc_context', true), 'false');
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  PERFORM set_config('app.emi_rpc_context', 'true', true);

  -- Delete in strict child-to-parent order respecting ON DELETE RESTRICT FKs
  DELETE FROM public.emi_installments ei WHERE ei.user_id = v_user_id;
  GET DIAGNOSTICS v_deleted_inst = ROW_COUNT;

  DELETE FROM public.transactions t WHERE t.user_id = v_user_id;
  GET DIAGNOSTICS v_deleted_tx = ROW_COUNT;

  DELETE FROM public.emi_plans ep WHERE ep.user_id = v_user_id;
  GET DIAGNOSTICS v_deleted_emi = ROW_COUNT;

  DELETE FROM public.categories c WHERE c.user_id = v_user_id;
  GET DIAGNOSTICS v_deleted_cat = ROW_COUNT;

  UPDATE public.profiles p
  SET
    initial_opening_balance_paise = 0,
    last_legacy_import_key = NULL,
    last_legacy_import_summary = NULL
  WHERE p.id = v_user_id;

  IF p_reseed_defaults THEN
    PERFORM public.seed_default_categories_internal(v_user_id);
  END IF;

  PERFORM set_config('app.emi_rpc_context', v_prev_ctx, true);

  RETURN jsonb_build_object(
    'deleted_installments', v_deleted_inst,
    'deleted_transactions', v_deleted_tx,
    'deleted_emi_plans', v_deleted_emi,
    'deleted_categories', v_deleted_cat,
    'defaults_reseeded', p_reseed_defaults
  );
END;
$$;

REVOKE ALL ON FUNCTION public.clear_user_financial_data(BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_user_financial_data(BOOLEAN) TO authenticated;
