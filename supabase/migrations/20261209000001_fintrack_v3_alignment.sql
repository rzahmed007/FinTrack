-- =============================================================================
-- FinTrack 3.0: Final Backend Alignment (Forward-Only, Non-Destructive)
-- =============================================================================
-- 1. Allow historical EMI-linked transactions (emi_id IS NOT NULL) to be
--    edited and deleted as normal expense transactions.
-- 2. Preserve all existing transactions, emi_plans, and emi_installments.
-- 3. Preserve ownership RLS policies and trg_transactions_balance_guard.
-- =============================================================================

-- Drop the EMI mutation guard trigger on public.transactions
DROP TRIGGER IF EXISTS trg_transactions_emi_guard ON public.transactions;

-- Drop restrictive EMI-only RLS policies on public.transactions
DROP POLICY IF EXISTS transactions_restrict_emi_insert ON public.transactions;
DROP POLICY IF EXISTS transactions_restrict_emi_update ON public.transactions;
DROP POLICY IF EXISTS transactions_restrict_emi_delete ON public.transactions;
