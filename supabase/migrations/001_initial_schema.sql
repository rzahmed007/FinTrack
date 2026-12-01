-- ============================================================================
-- 001_initial_schema.sql
-- FinTrack Core PostgreSQL Schema (Active Scope Only)
-- Active Modules: Profiles, User Settings, Categories, Transactions, EMI Plans, EMI Installments
-- Deferred (Not Created Here): Budget, Savings, Financial Goals, Investments
-- Execution Order: 1 of 4
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Payment Method Enum (Fixed 5 channels; legacy NULL allowed for untagged imports)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  CREATE TYPE public.payment_method_enum AS ENUM (
    'upi',
    'cash',
    'debit_card',
    'credit_card',
    'bank_transfer'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

-- ----------------------------------------------------------------------------
-- 2. profiles (1:1 with auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT 'FinTrack User'
    CHECK (char_length(trim(display_name)) BETWEEN 1 AND 80),
  email TEXT NOT NULL
    CHECK (char_length(trim(email)) BETWEEN 3 AND 320),
  currency TEXT NOT NULL DEFAULT 'INR'
    CHECK (currency IN ('INR')),
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata'
    CHECK (timezone = 'Asia/Kolkata'),
  initial_opening_balance_paise BIGINT NOT NULL DEFAULT 0,
  last_legacy_import_key TEXT,
  last_legacy_import_summary JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.profiles IS
  'User identity profile, INR currency baseline, Asia/Kolkata timezone, and opening balance in integer paise.';

-- ----------------------------------------------------------------------------
-- 3. user_settings (1:1 with profiles)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  theme_mode TEXT NOT NULL DEFAULT 'light'
    CHECK (theme_mode IN ('light', 'dark', 'system')),
  hide_balances BOOLEAN NOT NULL DEFAULT false,
  default_payment_method public.payment_method_enum DEFAULT 'upi',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.user_settings IS
  'Cross-device UI preferences (theme, privacy balance masking, default payment channel).';

-- ----------------------------------------------------------------------------
-- 4. categories (1:N from profiles; composite unique keys enforce cross-user & type FKs)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  slug TEXT NOT NULL
    CHECK (slug ~ '^[a-z0-9_]{2,64}$'),
  name TEXT NOT NULL
    CHECK (char_length(trim(name)) BETWEEN 1 AND 60),
  type TEXT NOT NULL
    CHECK (type IN ('income', 'expense')),
  expense_group TEXT,
  icon TEXT NOT NULL DEFAULT 'Tag'
    CHECK (char_length(trim(icon)) BETWEEN 1 AND 40),
  is_default BOOLEAN NOT NULL DEFAULT false,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0
    CHECK (sort_order >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Strict non-nullable loophole fix: expense categories MUST have expense_group; income MUST NOT
  CONSTRAINT chk_categories_expense_group CHECK (
    (type = 'expense' AND expense_group IN ('fixed', 'variable'))
    OR (type = 'income' AND expense_group IS NULL)
  ),
  CONSTRAINT uq_categories_user_slug UNIQUE (user_id, slug),
  -- Supports composite ownership & type FKs from transactions and emi_plans
  CONSTRAINT uq_categories_id_user_type UNIQUE (id, user_id, type)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_user_name_ci
  ON public.categories (user_id, lower(trim(name)));

CREATE INDEX IF NOT EXISTS idx_categories_user_type_active
  ON public.categories (user_id, type, is_archived, sort_order);

-- ----------------------------------------------------------------------------
-- 5. emi_plans (Normalized EMI configurations; archives preserve historical txs)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.emi_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID NOT NULL,
  -- Always 'expense'; used for composite FK verification against categories(id, user_id, type)
  category_type TEXT NOT NULL DEFAULT 'expense'
    CHECK (category_type = 'expense'),
  name TEXT NOT NULL
    CHECK (char_length(trim(name)) BETWEEN 1 AND 100),
  emi_category TEXT NOT NULL DEFAULT 'Other'
    CHECK (char_length(trim(emi_category)) BETWEEN 1 AND 40),
  monthly_installment_paise BIGINT NOT NULL
    CHECK (monthly_installment_paise > 0),
  total_installments INTEGER
    CHECK (total_installments IS NULL OR total_installments >= 1),
  total_loan_paise BIGINT
    CHECK (total_loan_paise IS NULL OR total_loan_paise > 0),
  interest_rate_bps INTEGER
    CHECK (interest_rate_bps IS NULL OR (interest_rate_bps >= 0 AND interest_rate_bps <= 100000)),
  start_date DATE NOT NULL,
  due_day SMALLINT NOT NULL DEFAULT 5
    CHECK (due_day BETWEEN 1 AND 28),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'completed', 'paused', 'archived')),
  idempotency_key TEXT
    CHECK (idempotency_key IS NULL OR char_length(trim(idempotency_key)) BETWEEN 1 AND 128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Enforces same-user AND expense-type category at database constraint level
  CONSTRAINT fk_emi_plans_category_owner_type
    FOREIGN KEY (category_id, user_id, category_type)
    REFERENCES public.categories (id, user_id, type)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT,
  CONSTRAINT uq_emi_plans_id_user UNIQUE (id, user_id),
  CONSTRAINT uq_emi_plans_user_idempotency UNIQUE (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_emi_plans_user_status
  ON public.emi_plans (user_id, status, start_date DESC);

-- ----------------------------------------------------------------------------
-- 6. transactions (Authoritative ledger; integer paise; cross-user FKs enforced)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID NOT NULL,
  emi_plan_id UUID,
  emi_installment_key TEXT,
  type TEXT NOT NULL
    CHECK (type IN ('income', 'expense')),
  amount_paise BIGINT NOT NULL
    CHECK (amount_paise > 0),
  transaction_date DATE NOT NULL,
  note TEXT
    CHECK (note IS NULL OR (char_length(trim(note)) > 0 AND char_length(note) <= 160)),
  payment_method public.payment_method_enum,
  status TEXT NOT NULL DEFAULT 'completed'
    CHECK (status IN ('completed', 'pending')),
  is_internal_transfer BOOLEAN NOT NULL DEFAULT false,
  idempotency_key TEXT
    CHECK (idempotency_key IS NULL OR char_length(trim(idempotency_key)) BETWEEN 1 AND 128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Enforces same-user AND exact category type match (income tx -> income cat, expense tx -> expense cat)
  CONSTRAINT fk_transactions_category_owner_type
    FOREIGN KEY (category_id, user_id, type)
    REFERENCES public.categories (id, user_id, type)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT,
  -- ON DELETE RESTRICT prevents conflicting SET NULL against NOT NULL user_id or chk_transactions_emi_pair;
  -- use archive_emi_plan() to retire plans with paid history cleanly.
  CONSTRAINT fk_transactions_emi_plan_owner
    FOREIGN KEY (emi_plan_id, user_id)
    REFERENCES public.emi_plans (id, user_id)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT,
  -- Strict EMI pair invariant: both NULL (regular tx) OR valid completed non-transfer expense EMI payment
  CONSTRAINT chk_transactions_emi_pair CHECK (
    (emi_plan_id IS NULL AND emi_installment_key IS NULL)
    OR (
      emi_plan_id IS NOT NULL
      AND emi_installment_key IS NOT NULL
      AND emi_installment_key ~ '^([0-9]{4}-(0[1-9]|1[0-2])|inst-[1-9][0-9]*)$'
      AND type = 'expense'
      AND status = 'completed'
      AND is_internal_transfer = false
    )
  ),
  -- Blocks duplicate monthly/numbered EMI expense transactions at DB level
  CONSTRAINT uq_transactions_emi_installment UNIQUE (emi_plan_id, emi_installment_key),
  CONSTRAINT uq_transactions_user_idempotency UNIQUE (user_id, idempotency_key),
  -- Composite key referenced by emi_installments to guarantee exact consistency
  CONSTRAINT uq_transactions_emi_consistency
    UNIQUE (id, user_id, emi_plan_id, emi_installment_key, amount_paise, transaction_date)
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_date
  ON public.transactions (user_id, transaction_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_user_reporting
  ON public.transactions (user_id, status, is_internal_transfer, type, transaction_date);

CREATE INDEX IF NOT EXISTS idx_transactions_user_category
  ON public.transactions (user_id, category_id, transaction_date);

CREATE INDEX IF NOT EXISTS idx_transactions_user_method
  ON public.transactions (user_id, payment_method);

-- ----------------------------------------------------------------------------
-- 7. emi_installments (Normalized payment records; 1:1 with transactions)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.emi_installments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emi_plan_id UUID NOT NULL,
  transaction_id UUID NOT NULL UNIQUE,
  installment_key TEXT NOT NULL
    CHECK (installment_key ~ '^([0-9]{4}-(0[1-9]|1[0-2])|inst-[1-9][0-9]*)$'),
  installment_number INTEGER NOT NULL
    CHECK (installment_number >= 1),
  amount_paise BIGINT NOT NULL
    CHECK (amount_paise > 0),
  paid_date DATE NOT NULL,
  note TEXT
    CHECK (note IS NULL OR (char_length(trim(note)) > 0 AND char_length(note) <= 160)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Enforces same-user EMI plan ownership; ON DELETE RESTRICT preserves financial audit integrity
  CONSTRAINT fk_emi_installments_plan_owner
    FOREIGN KEY (emi_plan_id, user_id)
    REFERENCES public.emi_plans (id, user_id)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT,
  -- Guarantees every paid installment points to an existing transaction with identical
  -- user_id, emi_plan_id, installment_key, amount_paise, and paid_date
  CONSTRAINT fk_emi_installments_tx_consistency
    FOREIGN KEY (transaction_id, user_id, emi_plan_id, installment_key, amount_paise, paid_date)
    REFERENCES public.transactions (id, user_id, emi_plan_id, emi_installment_key, amount_paise, transaction_date)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT
    DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT uq_emi_installments_plan_key UNIQUE (emi_plan_id, installment_key),
  CONSTRAINT uq_emi_installments_plan_num UNIQUE (emi_plan_id, installment_number)
);

CREATE INDEX IF NOT EXISTS idx_emi_installments_user_plan
  ON public.emi_installments (user_id, emi_plan_id, installment_number);
