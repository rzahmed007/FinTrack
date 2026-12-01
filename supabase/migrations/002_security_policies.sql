-- ============================================================================
-- 002_security_policies.sql
-- FinTrack Row Level Security (RLS) & Role Privilege Locks
-- Execution Order: 2 of 4 (Run immediately after 001_initial_schema.sql)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Least-Privilege Role Grants
-- ----------------------------------------------------------------------------
REVOKE ALL ON public.profiles FROM PUBLIC, anon;
REVOKE ALL ON public.user_settings FROM PUBLIC, anon;
REVOKE ALL ON public.categories FROM PUBLIC, anon;
REVOKE ALL ON public.emi_plans FROM PUBLIC, anon;
REVOKE ALL ON public.transactions FROM PUBLIC, anon;
REVOKE ALL ON public.emi_installments FROM PUBLIC, anon;

-- profiles: read & update only (created via auth trigger / initialize_user_profile RPC)
GRANT SELECT, UPDATE ON public.profiles TO authenticated;

-- user_settings: read & update/insert own preferences
GRANT SELECT, INSERT, UPDATE ON public.user_settings TO authenticated;

-- categories: CRUD own categories (historical deletes blocked by FK ON DELETE RESTRICT)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories TO authenticated;

-- emi_plans: read, update metadata, delete ONLY if unused (otherwise archive via RPC)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.emi_plans TO authenticated;

-- transactions: CRUD non-EMI transactions (EMI mutations blocked by RESTRICTIVE policy + trigger)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.transactions TO authenticated;

-- emi_installments: SELECT ONLY for authenticated clients!
-- All INSERT / UPDATE / DELETE mutations MUST flow through SECURITY DEFINER EMI RPCs.
REVOKE INSERT, UPDATE, DELETE ON public.emi_installments FROM authenticated;
GRANT SELECT ON public.emi_installments TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Enable & Force Row Level Security on All Tables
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
  USING (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- ----------------------------------------------------------------------------
-- 4. RLS Policies — user_settings
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS user_settings_select_own ON public.user_settings;
CREATE POLICY user_settings_select_own
  ON public.user_settings
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_settings_insert_own ON public.user_settings;
CREATE POLICY user_settings_insert_own
  ON public.user_settings
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_settings_update_own ON public.user_settings;
CREATE POLICY user_settings_update_own
  ON public.user_settings
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- ----------------------------------------------------------------------------
-- 5. RLS Policies — categories
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS categories_select_own ON public.categories;
CREATE POLICY categories_select_own
  ON public.categories
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS categories_insert_own ON public.categories;
CREATE POLICY categories_insert_own
  ON public.categories
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS categories_update_own ON public.categories;
CREATE POLICY categories_update_own
  ON public.categories
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS categories_delete_own ON public.categories;
CREATE POLICY categories_delete_own
  ON public.categories
  FOR DELETE
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- ----------------------------------------------------------------------------
-- 6. RLS Policies — emi_plans
-- Note: Every column reference inside EXISTS is explicitly table-qualified (c.id, emi_plans.category_id)
-- to eliminate ambiguity.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS emi_plans_select_own ON public.emi_plans;
CREATE POLICY emi_plans_select_own
  ON public.emi_plans
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS emi_plans_insert_own ON public.emi_plans;
CREATE POLICY emi_plans_insert_own
  ON public.emi_plans
  FOR INSERT
  TO authenticated
  WITH CHECK (
    emi_plans.user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = emi_plans.category_id
        AND c.user_id = (SELECT auth.uid())
        AND c.type = emi_plans.category_type
        AND c.type = 'expense'
        AND c.is_archived = false
    )
  );

DROP POLICY IF EXISTS emi_plans_update_own ON public.emi_plans;
CREATE POLICY emi_plans_update_own
  ON public.emi_plans
  FOR UPDATE
  TO authenticated
  USING (emi_plans.user_id = (SELECT auth.uid()))
  WITH CHECK (
    emi_plans.user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = emi_plans.category_id
        AND c.user_id = (SELECT auth.uid())
        AND c.type = emi_plans.category_type
        AND c.type = 'expense'
    )
  );

DROP POLICY IF EXISTS emi_plans_delete_own ON public.emi_plans;
CREATE POLICY emi_plans_delete_own
  ON public.emi_plans
  FOR DELETE
  TO authenticated
  USING (emi_plans.user_id = (SELECT auth.uid()));

-- ----------------------------------------------------------------------------
-- 7. RLS Policies — transactions
-- Explicit qualification fixes previous ambiguous `c.type = type` bug.
-- RESTRICTIVE policies block direct client mutations on EMI-linked transactions.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS transactions_select_own ON public.transactions;
CREATE POLICY transactions_select_own
  ON public.transactions
  FOR SELECT
  TO authenticated
  USING (transactions.user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS transactions_insert_own ON public.transactions;
CREATE POLICY transactions_insert_own
  ON public.transactions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    transactions.user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = transactions.category_id
        AND c.user_id = (SELECT auth.uid())
        AND c.type = transactions.type
        AND c.is_archived = false
    )
    AND (
      transactions.emi_plan_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.emi_plans ep
        WHERE ep.id = transactions.emi_plan_id
          AND ep.user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS transactions_update_own ON public.transactions;
CREATE POLICY transactions_update_own
  ON public.transactions
  FOR UPDATE
  TO authenticated
  USING (transactions.user_id = (SELECT auth.uid()))
  WITH CHECK (
    transactions.user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = transactions.category_id
        AND c.user_id = (SELECT auth.uid())
        AND c.type = transactions.type
    )
    AND (
      transactions.emi_plan_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.emi_plans ep
        WHERE ep.id = transactions.emi_plan_id
          AND ep.user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS transactions_delete_own ON public.transactions;
CREATE POLICY transactions_delete_own
  ON public.transactions
  FOR DELETE
  TO authenticated
  USING (transactions.user_id = (SELECT auth.uid()));

-- Restrictive policies: direct client operations cannot create, edit, or delete EMI-linked transactions
DROP POLICY IF EXISTS transactions_restrict_emi_insert ON public.transactions;
CREATE POLICY transactions_restrict_emi_insert
  ON public.transactions
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (transactions.emi_plan_id IS NULL AND transactions.emi_installment_key IS NULL)
    OR current_setting('app.emi_rpc_context', true) = 'true'
  );

DROP POLICY IF EXISTS transactions_restrict_emi_update ON public.transactions;
CREATE POLICY transactions_restrict_emi_update
  ON public.transactions
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (
    (transactions.emi_plan_id IS NULL AND transactions.emi_installment_key IS NULL)
    OR current_setting('app.emi_rpc_context', true) = 'true'
  )
  WITH CHECK (
    (transactions.emi_plan_id IS NULL AND transactions.emi_installment_key IS NULL)
    OR current_setting('app.emi_rpc_context', true) = 'true'
  );

DROP POLICY IF EXISTS transactions_restrict_emi_delete ON public.transactions;
CREATE POLICY transactions_restrict_emi_delete
  ON public.transactions
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (
    (transactions.emi_plan_id IS NULL AND transactions.emi_installment_key IS NULL)
    OR current_setting('app.emi_rpc_context', true) = 'true'
  );

-- ----------------------------------------------------------------------------
-- 8. RLS Policies — emi_installments (SELECT only for authenticated clients)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS emi_installments_select_own ON public.emi_installments;
CREATE POLICY emi_installments_select_own
  ON public.emi_installments
  FOR SELECT
  TO authenticated
  USING (emi_installments.user_id = (SELECT auth.uid()));
