-- =============================================================================
-- FinTrack 2.0: Non-Destructive Integrity & EMI v2 Migration
-- =============================================================================
-- 1. Support historical EMI installments without ledger transaction rows
-- 2. Support optional final_installment_paise and notes on emi_plans
-- 3. Add balance-validated transaction RPCs (create_transaction_v2, update_transaction_v2, delete_transaction_v2)
-- 4. Add create_emi_plan_v2 (no balance deduction on plan creation, supports historical imports)
-- 5. Tighten transactions_update_own RLS to reject archived categories
-- =============================================================================

-- 1. Schema extensions (non-destructive)
ALTER TABLE public.emi_installments
  ALTER COLUMN transaction_id DROP NOT NULL;

ALTER TABLE public.emi_installments
  ADD COLUMN IF NOT EXISTS is_historical BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.emi_plans
  ADD COLUMN IF NOT EXISTS final_installment_paise BIGINT NULL
    CHECK (final_installment_paise IS NULL OR final_installment_paise > 0);

ALTER TABLE public.emi_plans
  ADD COLUMN IF NOT EXISTS notes TEXT NULL;

-- 2. Helper: compute current available balance in paise for a user
CREATE OR REPLACE FUNCTION public._get_available_balance_paise(p_user_id UUID)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_opening BIGINT;
  v_net_tx BIGINT;
BEGIN
  SELECT COALESCE(initial_opening_balance_paise, 0)
    INTO v_opening
    FROM public.profiles
   WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found for user %', p_user_id;
  END IF;

  SELECT COALESCE(SUM(
    CASE
      WHEN type = 'income' THEN amount_paise
      WHEN type = 'expense' THEN -amount_paise
      ELSE 0
    END
  ), 0)
    INTO v_net_tx
    FROM public.transactions
   WHERE user_id = p_user_id
     AND status = 'completed'
     AND is_internal_transfer = false;

  RETURN v_opening + v_net_tx;
END;
$$;

REVOKE ALL ON FUNCTION public._get_available_balance_paise(UUID) FROM PUBLIC;

-- 3. create_transaction_v2: atomic balance-validated transaction creation
CREATE OR REPLACE FUNCTION public.create_transaction_v2(
  p_type TEXT,
  p_amount_paise BIGINT,
  p_category_id UUID,
  p_transaction_date DATE,
  p_note TEXT DEFAULT NULL,
  p_payment_method public.payment_method_enum DEFAULT 'upi',
  p_status TEXT DEFAULT 'completed',
  p_is_internal_transfer BOOLEAN DEFAULT false,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.transactions;
  v_balance BIGINT;
  v_shortfall BIGINT;
  v_cat_valid BOOLEAN;
  v_inserted public.transactions;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Transaction amount must be greater than zero';
  END IF;

  IF p_type NOT IN ('income', 'expense') THEN
    RAISE EXCEPTION 'Invalid transaction type: %', p_type;
  END IF;

  -- Lock profile row to serialize concurrent balance checks for this user
  PERFORM 1 FROM public.profiles WHERE id = v_user_id FOR UPDATE;

  -- Idempotency replay check
  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing
      FROM public.transactions
     WHERE user_id = v_user_id
       AND idempotency_key = p_idempotency_key
     LIMIT 1;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  -- Validate category ownership, type, and active status
  SELECT EXISTS (
    SELECT 1
      FROM public.categories c
     WHERE c.id = p_category_id
       AND c.user_id = v_user_id
       AND c.type = p_type
       AND c.is_archived = false
  ) INTO v_cat_valid;

  IF NOT v_cat_valid THEN
    RAISE EXCEPTION 'Invalid or archived category for this transaction';
  END IF;

  -- Validate available balance for completed non-transfer expenses (handle NULLs safely)
  IF p_type = 'expense'
     AND COALESCE(p_status, 'completed') = 'completed'
     AND COALESCE(p_is_internal_transfer, false) = false THEN
    v_balance := public._get_available_balance_paise(v_user_id);
    IF v_balance < p_amount_paise THEN
      v_shortfall := p_amount_paise - v_balance;
      RAISE EXCEPTION 'INSUFFICIENT_BALANCE:%', v_shortfall;
    END IF;
  END IF;

  INSERT INTO public.transactions (
    user_id,
    category_id,
    type,
    amount_paise,
    transaction_date,
    note,
    payment_method,
    status,
    is_internal_transfer,
    idempotency_key
  ) VALUES (
    v_user_id,
    p_category_id,
    p_type,
    p_amount_paise,
    p_transaction_date,
    p_note,
    COALESCE(p_payment_method, 'upi'),
    COALESCE(p_status, 'completed'),
    COALESCE(p_is_internal_transfer, false),
    p_idempotency_key
  )
  RETURNING * INTO v_inserted;

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.create_transaction_v2(TEXT, BIGINT, UUID, DATE, TEXT, public.payment_method_enum, TEXT, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_transaction_v2(TEXT, BIGINT, UUID, DATE, TEXT, public.payment_method_enum, TEXT, BOOLEAN, TEXT) TO authenticated;

-- 4. update_transaction_v2: atomic balance-validated transaction update
CREATE OR REPLACE FUNCTION public.update_transaction_v2(
  p_transaction_id UUID,
  p_type TEXT DEFAULT NULL,
  p_amount_paise BIGINT DEFAULT NULL,
  p_category_id UUID DEFAULT NULL,
  p_transaction_date DATE DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_payment_method public.payment_method_enum DEFAULT NULL,
  p_status TEXT DEFAULT NULL,
  p_is_internal_transfer BOOLEAN DEFAULT NULL
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_old public.transactions;
  v_new_type TEXT;
  v_new_amount BIGINT;
  v_new_cat UUID;
  v_new_status TEXT;
  v_new_transfer BOOLEAN;
  v_balance BIGINT;
  v_old_effect BIGINT := 0;
  v_new_effect BIGINT := 0;
  v_projected_balance BIGINT;
  v_cat_valid BOOLEAN;
  v_updated public.transactions;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = v_user_id FOR UPDATE;

  SELECT * INTO v_old
    FROM public.transactions
   WHERE id = p_transaction_id
     AND user_id = v_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found';
  END IF;

  v_new_type := COALESCE(p_type, v_old.type);
  v_new_amount := COALESCE(p_amount_paise, v_old.amount_paise);
  v_new_cat := COALESCE(p_category_id, v_old.category_id);
  v_new_status := COALESCE(p_status, v_old.status);
  v_new_transfer := COALESCE(p_is_internal_transfer, v_old.is_internal_transfer);

  IF v_new_amount <= 0 THEN
    RAISE EXCEPTION 'Transaction amount must be greater than zero';
  END IF;

  IF v_old.emi_plan_id IS NOT NULL AND (v_new_type <> v_old.type OR v_new_cat <> v_old.category_id) THEN
    RAISE EXCEPTION 'Cannot change type or category of an EMI-linked transaction';
  END IF;

  IF v_new_cat <> v_old.category_id OR v_new_type <> v_old.type THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.categories c
       WHERE c.id = v_new_cat
         AND c.user_id = v_user_id
         AND c.type = v_new_type
         AND c.is_archived = false
    ) INTO v_cat_valid;

    IF NOT v_cat_valid THEN
      RAISE EXCEPTION 'Invalid or archived category for this transaction';
    END IF;
  END IF;

  -- Check projected balance
  v_balance := public._get_available_balance_paise(v_user_id);

  IF v_old.status = 'completed' AND v_old.is_internal_transfer = false THEN
    v_old_effect := CASE WHEN v_old.type = 'income' THEN v_old.amount_paise ELSE -v_old.amount_paise END;
  END IF;

  IF v_new_status = 'completed' AND v_new_transfer = false THEN
    v_new_effect := CASE WHEN v_new_type = 'income' THEN v_new_amount ELSE -v_new_amount END;
  END IF;

  v_projected_balance := v_balance - v_old_effect + v_new_effect;
  IF v_projected_balance < 0 THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE:%', ABS(v_projected_balance);
  END IF;

  UPDATE public.transactions
     SET type = v_new_type,
         amount_paise = v_new_amount,
         category_id = v_new_cat,
         transaction_date = COALESCE(p_transaction_date, v_old.transaction_date),
         note = COALESCE(p_note, v_old.note),
         payment_method = COALESCE(p_payment_method, v_old.payment_method),
         status = v_new_status,
         is_internal_transfer = v_new_transfer,
         updated_at = NOW()
   WHERE id = p_transaction_id
     AND user_id = v_user_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.update_transaction_v2(UUID, TEXT, BIGINT, UUID, DATE, TEXT, public.payment_method_enum, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_transaction_v2(UUID, TEXT, BIGINT, UUID, DATE, TEXT, public.payment_method_enum, TEXT, BOOLEAN) TO authenticated;

-- 5. delete_transaction_v2: atomic balance-validated transaction deletion
CREATE OR REPLACE FUNCTION public.delete_transaction_v2(p_transaction_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_old public.transactions;
  v_balance BIGINT;
  v_projected BIGINT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = v_user_id FOR UPDATE;

  SELECT * INTO v_old
    FROM public.transactions
   WHERE id = p_transaction_id
     AND user_id = v_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found';
  END IF;

  IF v_old.emi_plan_id IS NOT NULL THEN
    RAISE EXCEPTION 'EMI-linked transactions must be reversed from the EMI module';
  END IF;

  IF v_old.type = 'income' AND v_old.status = 'completed' AND v_old.is_internal_transfer = false THEN
    v_balance := public._get_available_balance_paise(v_user_id);
    v_projected := v_balance - v_old.amount_paise;
    IF v_projected < 0 THEN
      RAISE EXCEPTION 'INSUFFICIENT_BALANCE:%', ABS(v_projected);
    END IF;
  END IF;

  DELETE FROM public.transactions
   WHERE id = p_transaction_id
     AND user_id = v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_transaction_v2(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_transaction_v2(UUID) TO authenticated;

-- 6. create_emi_plan_v2: create EMI plan WITHOUT deducting current balance
--    Supports importing previously paid installments as historical records.
CREATE OR REPLACE FUNCTION public.create_emi_plan_v2(
  p_name TEXT,
  p_category_id UUID,
  p_monthly_installment_paise BIGINT,
  p_total_installments INTEGER,
  p_start_date DATE,
  p_due_day INTEGER DEFAULT 5,
  p_total_loan_paise BIGINT DEFAULT NULL,
  p_final_installment_paise BIGINT DEFAULT NULL,
  p_previously_paid_installments INTEGER DEFAULT 0,
  p_emi_category TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.emi_plans
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.emi_plans;
  v_plan public.emi_plans;
  v_prev_paid INTEGER := COALESCE(p_previously_paid_installments, 0);
  v_status TEXT;
  i INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_monthly_installment_paise IS NULL OR p_monthly_installment_paise <= 0 THEN
    RAISE EXCEPTION 'Monthly installment must be greater than zero';
  END IF;

  IF p_total_installments IS NULL OR p_total_installments < 1 THEN
    RAISE EXCEPTION 'Total installments must be at least 1';
  END IF;

  IF v_prev_paid < 0 OR v_prev_paid > p_total_installments THEN
    RAISE EXCEPTION 'Previously paid installments must be between 0 and total installments';
  END IF;

  -- Validate EMI category ownership, type, and active status
  IF NOT EXISTS (
    SELECT 1
      FROM public.categories c
     WHERE c.id = p_category_id
       AND c.user_id = v_user_id
       AND c.type = 'expense'
       AND c.is_archived = false
  ) THEN
    RAISE EXCEPTION 'Invalid or archived expense category for EMI plan';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing
      FROM public.emi_plans
     WHERE user_id = v_user_id
       AND idempotency_key = p_idempotency_key
     LIMIT 1;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  v_status := CASE WHEN v_prev_paid >= p_total_installments THEN 'completed' ELSE 'active' END;

  INSERT INTO public.emi_plans (
    user_id,
    category_id,
    category_type,
    name,
    emi_category,
    monthly_installment_paise,
    total_installments,
    total_loan_paise,
    final_installment_paise,
    start_date,
    due_day,
    status,
    next_installment_number,
    notes,
    idempotency_key
  ) VALUES (
    v_user_id,
    p_category_id,
    'expense',
    trim(p_name),
    p_emi_category,
    p_monthly_installment_paise,
    p_total_installments,
    p_total_loan_paise,
    p_final_installment_paise,
    p_start_date,
    COALESCE(p_due_day, 5),
    v_status,
    v_prev_paid + 1,
    p_notes,
    p_idempotency_key
  )
  RETURNING * INTO v_plan;

  -- Insert historical installments without touching current available balance
  FOR i IN 1..v_prev_paid LOOP
    INSERT INTO public.emi_installments (
      user_id,
      emi_plan_id,
      transaction_id,
      installment_key,
      installment_number,
      amount_paise,
      paid_date,
      note,
      is_historical
    ) VALUES (
      v_user_id,
      v_plan.id,
      NULL,
      'hist-' || i,
      i,
      CASE
        WHEN i = p_total_installments AND p_final_installment_paise IS NOT NULL THEN p_final_installment_paise
        ELSE p_monthly_installment_paise
      END,
      (p_start_date + ((i - 1) || ' months')::INTERVAL)::DATE,
      'Previously paid (imported)',
      true
    );
  END LOOP;

  RETURN v_plan;
END;
$$;

REVOKE ALL ON FUNCTION public.create_emi_plan_v2(TEXT, UUID, BIGINT, INTEGER, DATE, INTEGER, BIGINT, BIGINT, INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_emi_plan_v2(TEXT, UUID, BIGINT, INTEGER, DATE, INTEGER, BIGINT, BIGINT, INTEGER, TEXT, TEXT, TEXT) TO authenticated;

-- 7. Tighten transactions_update_own RLS to reject archived categories (fix c.type = transactions.type)
DROP POLICY IF EXISTS transactions_update_own ON public.transactions;
CREATE POLICY transactions_update_own
  ON public.transactions
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
        FROM public.categories c
       WHERE c.id = category_id
         AND c.user_id = (SELECT auth.uid())
         AND c.type = transactions.type
         AND c.is_archived = false
    )
  );

-- 8. Trigger guard: prevent direct PostgREST mutations from creating a negative balance
CREATE OR REPLACE FUNCTION public._trg_transactions_balance_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := COALESCE(NEW.user_id, OLD.user_id);
  v_balance BIGINT;
BEGIN
  PERFORM 1 FROM public.profiles WHERE id = v_user_id FOR UPDATE;
  v_balance := public._get_available_balance_paise(v_user_id);
  IF v_balance < 0 THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE:%', ABS(v_balance);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_balance_guard ON public.transactions;
CREATE TRIGGER trg_transactions_balance_guard
  AFTER INSERT OR UPDATE OR DELETE ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public._trg_transactions_balance_guard();
