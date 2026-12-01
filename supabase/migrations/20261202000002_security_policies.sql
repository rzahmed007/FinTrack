-- ============================================================================
-- 20261202000002_security_policies.sql
-- FinTrack Least-Privilege Grants & Row Level Security (Migration 2 of 4)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Least-Privilege Role Grants (Zero anon access; column-scoped updates on protected tables)
-- ----------------------------------------------------------------------------
REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.user_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.categories FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.emi_plans FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.transactions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.emi_installments FROM PUBLIC, anon, authenticated;

-- profiles: authenticated clients can read own row & update ONLY display_name + opening balance.
-- email, currency, timezone, last_legacy_import_key/hash/summary are protected!
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (display_name, initial_opening_balance_paise) ON public.profiles TO authenticated;

-- user_settings: read & update/insert own preferences
GRANT SELECT, INSERT ON public.user_settings TO authenticated;
GRANT UPDATE (theme_mode, hide_balances, default_payment_method) ON public.user_settings TO authenticated;

-- categories: CRUD own categories (historical deletes & invalid type changes blocked by FK/triggers)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories TO authenticated;

-- emi_plans: SELECT, DELETE (only if zero payments/transactions via FK RESTRICT),
-- and UPDATE ONLY on editable metadata columns (creation MUST go through atomic create_emi_and_record_first_payment RPC;
-- next_installment_number & idempotency_* are protected!).
GRANT SELECT, DELETE ON public.emi_plans TO authenticated;
GRANT UPDATE (
  category_id,
  name,
  emi_category,
  monthly_installment_paise,
  total_installments,
  total_loan_paise,
  interest_rate_bps,
  due_day,
  status
) ON public.emi_plans TO authenticated;

-- transactions: CRUD regular transactions (EMI mutations blocked by RESTRICTIVE policy + SECURITY INVOKER trigger)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.transactions TO authenticated;

-- emi_installments: strictly read-only for authenticated clients
GRANT SELECT ON public.emi_installments TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Enable & Force Row Level Security on All 6 Tables
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings FORCE ROW LEVEL SECURITY;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;

ALTER TABLE public.emi_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emi_plans FORCE ROW LEVEL SECURITY;

ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.emi_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emi_installments FORCE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 3. RLS Policies — profiles
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (public.profiles.id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (public.profiles.id = (SELECT auth.uid()))
  WITH CHECK (public.profiles.id = (SELECT auth.uid()));

-- ----------------------------------------------------------------------------
-- 4. RLS Policies — user_settings
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS user_settings_select_own ON public.user_settings;
CREATE POLICY user_settings_select_own
  ON public.user_settings
  FOR SELECT
  TO authenticated
  USING (public.user_settings.user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_settings_insert_own ON public.user_settings;
CREATE POLICY user_settings_insert_own
  ON public.user_settings
  FOR INSERT
  TO authenticated
  WITH CHECK (public.user_settings.user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_settings_update_own ON public.user_settings;
CREATE POLICY user_settings_update_own
  ON public.user_settings
  FOR UPDATE
  TO authenticated
  USING (public.user_settings.user_id = (SELECT auth.uid()))
  WITH CHECK (public.user_settings.user_id = (SELECT auth.uid()));

-- ----------------------------------------------------------------------------
-- 5. RLS Policies — categories
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS categories_select_own ON public.categories;
CREATE POLICY categories_select_own
  ON public.categories
  FOR SELECT
  TO authenticated
  USING (public.categories.user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS categories_insert_own ON public.categories;
CREATE POLICY categories_insert_own
  ON public.categories
  FOR INSERT
  TO authenticated
  WITH CHECK (public.categories.user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS categories_update_own ON public.categories;
CREATE POLICY categories_update_own
  ON public.categories
  FOR UPDATE
  TO authenticated
  USING (public.categories.user_id = (SELECT auth.uid()))
  WITH CHECK (public.categories.user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS categories_delete_own ON public.categories;
CREATE POLICY categories_delete_own
  ON public.categories
  FOR DELETE
  TO authenticated
  USING (public.categories.user_id = (SELECT auth.uid()));

-- ----------------------------------------------------------------------------
-- 6. RLS Policies — emi_plans
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS emi_plans_select_own ON public.emi_plans;
CREATE POLICY emi_plans_select_own
  ON public.emi_plans
  FOR SELECT
  TO authenticated
  USING (public.emi_plans.user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS emi_plans_update_own ON public.emi_plans;
CREATE POLICY emi_plans_update_own
  ON public.emi_plans
  FOR UPDATE
  TO authenticated
  USING (public.emi_plans.user_id = (SELECT auth.uid()))
  WITH CHECK (
    public.emi_plans.user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = public.emi_plans.category_id
        AND c.user_id = (SELECT auth.uid())
        AND c.type = public.emi_plans.category_type
        AND c.type = 'expense'
        AND c.is_archived = false
    )
  );

DROP POLICY IF EXISTS emi_plans_delete_own ON public.emi_plans;
CREATE POLICY emi_plans_delete_own
  ON public.emi_plans
  FOR DELETE
  TO authenticated
  USING (public.emi_plans.user_id = (SELECT auth.uid()));

-- ----------------------------------------------------------------------------
-- 7. RLS Policies — transactions
-- Every column explicitly table-qualified; RESTRICTIVE guards verify BOTH
-- execution via non-client role (SECURITY DEFINER RPC owner) AND rpc context GUC,
-- so calling `set_config('app.emi_rpc_context', 'true', true)` as `authenticated` CANNOT bypass RLS.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS transactions_select_own ON public.transactions;
CREATE POLICY transactions_select_own
  ON public.transactions
  FOR SELECT
  TO authenticated
  USING (public.transactions.user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS transactions_insert_own ON public.transactions;
CREATE POLICY transactions_insert_own
  ON public.transactions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.transactions.user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = public.transactions.category_id
        AND c.user_id = (SELECT auth.uid())
        AND c.type = public.transactions.type
        AND c.is_archived = false
    )
    AND (
      public.transactions.emi_plan_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.emi_plans ep
        WHERE ep.id = public.transactions.emi_plan_id
          AND ep.user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS transactions_update_own ON public.transactions;
CREATE POLICY transactions_update_own
  ON public.transactions
  FOR UPDATE
  TO authenticated
  USING (public.transactions.user_id = (SELECT auth.uid()))
  WITH CHECK (
    public.transactions.user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = public.transactions.category_id
        AND c.user_id = (SELECT auth.uid())
        AND c.type = public.transactions.type
    )
    AND (
      public.transactions.emi_plan_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.emi_plans ep
        WHERE ep.id = public.transactions.emi_plan_id
          AND ep.user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS transactions_delete_own ON public.transactions;
CREATE POLICY transactions_delete_own
  ON public.transactions
  FOR DELETE
  TO authenticated
  USING (public.transactions.user_id = (SELECT auth.uid()));

-- Anti-spoofing RESTRICTIVE EMI guards:
-- Direct authenticated calls have current_user IN ('authenticated', 'anon'), so even if a client
-- runs set_config('app.emi_rpc_context', 'true', true), direct EMI mutations remain blocked.
DROP POLICY IF EXISTS transactions_restrict_emi_insert ON public.transactions;
CREATE POLICY transactions_restrict_emi_insert
  ON public.transactions
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (public.transactions.emi_plan_id IS NULL AND public.transactions.emi_installment_key IS NULL)
    OR (
      current_user NOT IN ('authenticated', 'anon')
      AND current_setting('app.emi_rpc_context', true) = 'true'
    )
  );

DROP POLICY IF EXISTS transactions_restrict_emi_update ON public.transactions;
CREATE POLICY transactions_restrict_emi_update
  ON public.transactions
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (
    (public.transactions.emi_plan_id IS NULL AND public.transactions.emi_installment_key IS NULL)
    OR (
      current_user NOT IN ('authenticated', 'anon')
      AND current_setting('app.emi_rpc_context', true) = 'true'
    )
  )
  WITH CHECK (
    (public.transactions.emi_plan_id IS NULL AND public.transactions.emi_installment_key IS NULL)
    OR (
      current_user NOT IN ('authenticated', 'anon')
      AND current_setting('app.emi_rpc_context', true) = 'true'
    )
  );

DROP POLICY IF EXISTS transactions_restrict_emi_delete ON public.transactions;
CREATE POLICY transactions_restrict_emi_delete
  ON public.transactions
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (
    (public.transactions.emi_plan_id IS NULL AND public.transactions.emi_installment_key IS NULL)
    OR (
      current_user NOT IN ('authenticated', 'anon')
      AND current_setting('app.emi_rpc_context', true) = 'true'
    )
  );

-- ----------------------------------------------------------------------------
-- 8. RLS Policies — emi_installments (SELECT only for authenticated)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS emi_installments_select_own ON public.emi_installments;
CREATE POLICY emi_installments_select_own
  ON public.emi_installments
  FOR SELECT
  TO authenticated
  USING (public.emi_installments.user_id = (SELECT auth.uid()));
