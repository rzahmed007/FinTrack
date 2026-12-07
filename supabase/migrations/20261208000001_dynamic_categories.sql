-- =============================================================================
-- FinTrack 2.0: Dynamic Category Management (Non-Destructive)
-- =============================================================================
-- 1. Add color column to public.categories
-- 2. Add composite index for fast active category lookups by user & type
-- 3. Ensure RLS policies allow user-scoped CRUD on categories
-- =============================================================================

ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS color TEXT NOT NULL DEFAULT '#18181B';

CREATE INDEX IF NOT EXISTS idx_categories_user_type_active
  ON public.categories (user_id, type, is_archived, sort_order);

CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_user_type_name
  ON public.categories (user_id, type, lower(trim(name)));

-- Disable automatic default category seeding for new users
CREATE OR REPLACE FUNCTION public.seed_default_categories_internal(p_user_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- FinTrack 2.0: New users start with zero categories
  RETURN 0;
END;
$$;

-- Ensure authenticated users can insert, update, and delete their own categories
-- (ON DELETE RESTRICT on transactions.category_id and emi_plans.category_id
--  automatically blocks permanent deletion of referenced categories)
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
