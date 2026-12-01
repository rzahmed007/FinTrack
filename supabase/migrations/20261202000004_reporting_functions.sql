-- ============================================================================
-- 20261202000004_reporting_functions.sql
-- FinTrack Reporting View & Server-Side Analytics RPCs (Migration 4 of 4)
-- Integer-paise precision, Asia/Kolkata dates, zero Budget/Savings dependencies
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Security-Invoker View: Completed Non-Transfer Ledger Enriched with Category
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_completed_ledger
WITH (security_invoker = true) AS
SELECT
  t.id,
  t.user_id,
  t.type,
  t.amount_paise,
  t.transaction_date,
  t.note,
  t.payment_method,
  t.emi_plan_id,
  t.emi_installment_key,
  t.category_id,
  c.slug AS category_slug,
  c.name AS category_name,
  c.expense_group,
  c.icon AS category_icon,
  t.created_at,
  t.updated_at
FROM public.transactions t
JOIN public.categories c
  ON c.id = t.category_id
 AND c.user_id = t.user_id
WHERE t.status = 'completed'
  AND t.is_internal_transfer = false;

REVOKE ALL ON public.v_completed_ledger FROM PUBLIC, anon;
GRANT SELECT ON public.v_completed_ledger TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. RPC: Dashboard Summary (Integer Paise, Prior Carry-Forward Opening Balance)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_dashboard_summary(
  p_year INTEGER,
  p_month INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_month_start DATE;
  v_month_end DATE;
  v_initial_opening BIGINT := 0;
  v_prior_net BIGINT := 0;
  v_opening_balance BIGINT := 0;
  v_salary BIGINT := 0;
  v_parent_support BIGINT := 0;
  v_relatives BIGINT := 0;
  v_friends BIGINT := 0;
  v_freelance BIGINT := 0;
  v_bonus BIGINT := 0;
  v_other_income BIGINT := 0;
  v_total_income BIGINT := 0;
  v_fixed_expenses BIGINT := 0;
  v_variable_expenses BIGINT := 0;
  v_total_expenses BIGINT := 0;
  v_net_cash_flow BIGINT := 0;
  v_recent_tx JSONB;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_month < 1 OR p_month > 12 OR p_year < 1970 OR p_year > 2100 THEN
    RAISE EXCEPTION 'Invalid year (%) or month (%)', p_year, p_month USING ERRCODE = '22023';
  END IF;

  v_month_start := make_date(p_year, p_month, 1);
  v_month_end := (v_month_start + INTERVAL '1 month - 1 day')::DATE;

  SELECT COALESCE(p.initial_opening_balance_paise, 0)
  INTO v_initial_opening
  FROM public.profiles p
  WHERE p.id = v_user_id;

  SELECT COALESCE(
    SUM(CASE WHEN t.type = 'income' THEN t.amount_paise ELSE -t.amount_paise END),
    0
  )::BIGINT
  INTO v_prior_net
  FROM public.transactions t
  WHERE t.user_id = v_user_id
    AND t.status = 'completed'
    AND t.is_internal_transfer = false
    AND t.transaction_date < v_month_start;

  v_opening_balance := v_initial_opening + v_prior_net;

  SELECT
    COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'income' AND c.slug = 'salary'), 0)::BIGINT,
    COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'income' AND c.slug = 'parent_support'), 0)::BIGINT,
    COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'income' AND c.slug = 'relatives'), 0)::BIGINT,
    COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'income' AND c.slug = 'friends'), 0)::BIGINT,
    COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'income' AND c.slug = 'freelance'), 0)::BIGINT,
    COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'income' AND c.slug = 'bonus'), 0)::BIGINT,
    COALESCE(SUM(t.amount_paise) FILTER (
      WHERE t.type = 'income'
        AND c.slug NOT IN ('salary', 'parent_support', 'relatives', 'friends', 'freelance', 'bonus')
    ), 0)::BIGINT,
    COALESCE(SUM(t.amount_paise) FILTER (
      WHERE t.type = 'expense' AND (t.emi_plan_id IS NOT NULL OR c.expense_group = 'fixed')
    ), 0)::BIGINT,
    COALESCE(SUM(t.amount_paise) FILTER (
      WHERE t.type = 'expense' AND t.emi_plan_id IS NULL AND c.expense_group = 'variable'
    ), 0)::BIGINT
  INTO
    v_salary, v_parent_support, v_relatives, v_friends, v_freelance, v_bonus, v_other_income,
    v_fixed_expenses, v_variable_expenses
  FROM public.transactions t
  JOIN public.categories c ON c.id = t.category_id AND c.user_id = t.user_id
  WHERE t.user_id = v_user_id
    AND t.status = 'completed'
    AND t.is_internal_transfer = false
    AND t.transaction_date BETWEEN v_month_start AND v_month_end;

  v_total_income := v_salary + v_parent_support + v_relatives + v_friends + v_freelance + v_bonus + v_other_income;
  v_total_expenses := v_fixed_expenses + v_variable_expenses;
  v_net_cash_flow := v_total_income - v_total_expenses;

  SELECT COALESCE(jsonb_agg(sub.row_json), '[]'::jsonb)
  INTO v_recent_tx
  FROM (
    SELECT to_jsonb(l) AS row_json
    FROM public.v_completed_ledger l
    WHERE l.user_id = v_user_id
      AND l.transaction_date BETWEEN v_month_start AND v_month_end
    ORDER BY l.transaction_date DESC, l.created_at DESC
    LIMIT 5
  ) sub;

  RETURN jsonb_build_object(
    'month_key', to_char(v_month_start, 'YYYY-MM'),
    'opening_balance_paise', v_opening_balance,
    'closing_balance_paise', v_opening_balance + v_net_cash_flow,
    'available_balance_paise', v_opening_balance + v_net_cash_flow,
    'salary_paise', v_salary,
    'parent_support_paise', v_parent_support,
    'relatives_paise', v_relatives,
    'friends_paise', v_friends,
    'freelance_paise', v_freelance,
    'bonus_paise', v_bonus,
    'other_income_paise', v_other_income,
    'total_income_paise', v_total_income,
    'fixed_expenses_paise', v_fixed_expenses,
    'variable_expenses_paise', v_variable_expenses,
    'total_expenses_paise', v_total_expenses,
    'net_cash_flow_paise', v_net_cash_flow,
    'recent_transactions', v_recent_tx
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_dashboard_summary(INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_summary(INTEGER, INTEGER) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. RPC: Comprehensive Financial Report
-- Correction #5:
--   - outstanding_principal_paise is computed ONLY when total_loan_paise IS NOT NULL AND interest_rate_bps = 0
--     (explicit zero-interest loan where every rupee paid reduces principal 1:1).
--   - For interest-bearing loans (interest_rate_bps > 0) or unknown interest (interest_rate_bps IS NULL)
--     or unspecified loan amount, returns NULL rather than misleadingly subtracting full EMIs from principal.
--   - remaining_scheduled_paise is returned separately from outstanding_principal_paise.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_financial_report(
  p_start DATE,
  p_end DATE,
  p_prev_start DATE DEFAULT NULL,
  p_prev_end DATE DEFAULT NULL,
  p_type TEXT DEFAULT 'all',
  p_category_id UUID DEFAULT NULL,
  p_payment_method TEXT DEFAULT 'all',
  p_granularity TEXT DEFAULT 'weekly'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_today_ist DATE := (now() AT TIME ZONE 'Asia/Kolkata')::DATE;
  v_span_days INTEGER;
  v_prev_start DATE;
  v_prev_end DATE;
  v_elapsed_days INTEGER;
  v_cur_income BIGINT := 0;
  v_cur_expenses BIGINT := 0;
  v_cur_emi_paid BIGINT := 0;
  v_cur_income_count INTEGER := 0;
  v_cur_expense_count INTEGER := 0;
  v_prev_income BIGINT := 0;
  v_prev_expenses BIGINT := 0;
  v_highest_tx JSONB := NULL;
  v_grouped_series JSONB := '[]'::jsonb;
  v_expense_breakdown JSONB := '[]'::jsonb;
  v_income_breakdown JSONB := '[]'::jsonb;
  v_payment_methods JSONB := '[]'::jsonb;
  v_emi_analysis JSONB := '{}'::jsonb;
  v_current_month_key TEXT := to_char((now() AT TIME ZONE 'Asia/Kolkata')::DATE, 'YYYY-MM');
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN
    RAISE EXCEPTION 'Invalid reporting date range' USING ERRCODE = '22023';
  END IF;

  IF p_type NOT IN ('all', 'income', 'expense') THEN
    RAISE EXCEPTION 'Invalid p_type filter "%"', p_type USING ERRCODE = '22023';
  END IF;

  IF p_granularity NOT IN ('daily', 'weekly', 'monthly') THEN
    RAISE EXCEPTION 'Invalid p_granularity "%"', p_granularity USING ERRCODE = '22023';
  END IF;

  v_span_days := (p_end - p_start) + 1;
  v_prev_end := COALESCE(p_prev_end, p_start - 1);
  v_prev_start := COALESCE(p_prev_start, v_prev_end - (v_span_days - 1));

  IF v_today_ist < p_start THEN
    v_elapsed_days := 0;
  ELSE
    v_elapsed_days := GREATEST(1, (LEAST(p_end, v_today_ist) - p_start) + 1);
  END IF;

  SELECT
    COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'income'), 0)::BIGINT,
    COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'expense'), 0)::BIGINT,
    COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'expense' AND t.emi_plan_id IS NOT NULL), 0)::BIGINT,
    COUNT(*) FILTER (WHERE t.type = 'income')::INTEGER,
    COUNT(*) FILTER (WHERE t.type = 'expense')::INTEGER
  INTO v_cur_income, v_cur_expenses, v_cur_emi_paid, v_cur_income_count, v_cur_expense_count
  FROM public.transactions t
  WHERE t.user_id = v_user_id
    AND t.status = 'completed'
    AND t.is_internal_transfer = false
    AND t.transaction_date BETWEEN p_start AND p_end
    AND (p_type = 'all' OR t.type = p_type)
    AND (p_category_id IS NULL OR t.category_id = p_category_id)
    AND (
      p_payment_method = 'all'
      OR (p_payment_method = 'unspecified' AND t.payment_method IS NULL)
      OR (t.payment_method::TEXT = p_payment_method)
    );

  SELECT
    COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'income'), 0)::BIGINT,
    COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'expense'), 0)::BIGINT
  INTO v_prev_income, v_prev_expenses
  FROM public.transactions t
  WHERE t.user_id = v_user_id
    AND t.status = 'completed'
    AND t.is_internal_transfer = false
    AND t.transaction_date BETWEEN v_prev_start AND v_prev_end
    AND (p_type = 'all' OR t.type = p_type)
    AND (p_category_id IS NULL OR t.category_id = p_category_id)
    AND (
      p_payment_method = 'all'
      OR (p_payment_method = 'unspecified' AND t.payment_method IS NULL)
      OR (t.payment_method::TEXT = p_payment_method)
    );

  SELECT to_jsonb(h)
  INTO v_highest_tx
  FROM (
    SELECT
      t.id,
      t.amount_paise,
      t.transaction_date,
      t.note,
      t.category_id,
      c.name AS category_name
    FROM public.transactions t
    JOIN public.categories c ON c.id = t.category_id AND c.user_id = t.user_id
    WHERE t.user_id = v_user_id
      AND t.status = 'completed'
      AND t.is_internal_transfer = false
      AND t.type = 'expense'
      AND t.transaction_date BETWEEN p_start AND p_end
      AND (p_type = 'all' OR t.type = p_type)
      AND (p_category_id IS NULL OR t.category_id = p_category_id)
      AND (
        p_payment_method = 'all'
        OR (p_payment_method = 'unspecified' AND t.payment_method IS NULL)
        OR (t.payment_method::TEXT = p_payment_method)
      )
    ORDER BY t.amount_paise DESC, t.transaction_date DESC
    LIMIT 1
  ) h;

  SELECT COALESCE(jsonb_agg(row_data ORDER BY total_paise DESC), '[]'::jsonb)
  INTO v_expense_breakdown
  FROM (
    SELECT
      c.id AS category_id,
      c.slug AS category_slug,
      c.name AS category_name,
      c.expense_group,
      c.icon,
      SUM(t.amount_paise)::BIGINT AS total_paise,
      COUNT(*)::INTEGER AS transaction_count,
      CASE
        WHEN v_cur_expenses > 0
          THEN ROUND((SUM(t.amount_paise)::NUMERIC / v_cur_expenses::NUMERIC) * 100, 1)
        ELSE 0
      END AS percentage
    FROM public.transactions t
    JOIN public.categories c ON c.id = t.category_id AND c.user_id = t.user_id
    WHERE t.user_id = v_user_id
      AND t.status = 'completed'
      AND t.is_internal_transfer = false
      AND t.type = 'expense'
      AND t.transaction_date BETWEEN p_start AND p_end
      AND (p_type = 'all' OR p_type = 'expense')
      AND (p_category_id IS NULL OR t.category_id = p_category_id)
      AND (
        p_payment_method = 'all'
        OR (p_payment_method = 'unspecified' AND t.payment_method IS NULL)
        OR (t.payment_method::TEXT = p_payment_method)
      )
    GROUP BY c.id, c.slug, c.name, c.expense_group, c.icon
  ) row_data;

  SELECT COALESCE(jsonb_agg(row_data ORDER BY total_paise DESC), '[]'::jsonb)
  INTO v_income_breakdown
  FROM (
    SELECT
      c.id AS category_id,
      c.slug AS category_slug,
      c.name AS category_name,
      c.icon,
      SUM(t.amount_paise)::BIGINT AS total_paise,
      COUNT(*)::INTEGER AS transaction_count,
      CASE
        WHEN v_cur_income > 0
          THEN ROUND((SUM(t.amount_paise)::NUMERIC / v_cur_income::NUMERIC) * 100, 1)
        ELSE 0
      END AS percentage
    FROM public.transactions t
    JOIN public.categories c ON c.id = t.category_id AND c.user_id = t.user_id
    WHERE t.user_id = v_user_id
      AND t.status = 'completed'
      AND t.is_internal_transfer = false
      AND t.type = 'income'
      AND t.transaction_date BETWEEN p_start AND p_end
      AND (p_type = 'all' OR p_type = 'income')
      AND (p_category_id IS NULL OR t.category_id = p_category_id)
      AND (
        p_payment_method = 'all'
        OR (p_payment_method = 'unspecified' AND t.payment_method IS NULL)
        OR (t.payment_method::TEXT = p_payment_method)
      )
    GROUP BY c.id, c.slug, c.name, c.icon
  ) row_data;

  SELECT COALESCE(jsonb_agg(row_data ORDER BY total_paise DESC), '[]'::jsonb)
  INTO v_payment_methods
  FROM (
    SELECT
      COALESCE(t.payment_method::TEXT, 'unspecified') AS method,
      SUM(t.amount_paise)::BIGINT AS total_paise,
      COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'income'), 0)::BIGINT AS income_paise,
      COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'expense'), 0)::BIGINT AS expense_paise,
      COUNT(*)::INTEGER AS transaction_count,
      CASE
        WHEN (v_cur_income + v_cur_expenses) > 0
          THEN ROUND((SUM(t.amount_paise)::NUMERIC / (v_cur_income + v_cur_expenses)::NUMERIC) * 100, 1)
        ELSE 0
      END AS percentage
    FROM public.transactions t
    WHERE t.user_id = v_user_id
      AND t.status = 'completed'
      AND t.is_internal_transfer = false
      AND t.transaction_date BETWEEN p_start AND p_end
      AND (p_type = 'all' OR t.type = p_type)
      AND (p_category_id IS NULL OR t.category_id = p_category_id)
      AND (
        p_payment_method = 'all'
        OR (p_payment_method = 'unspecified' AND t.payment_method IS NULL)
        OR (t.payment_method::TEXT = p_payment_method)
      )
    GROUP BY COALESCE(t.payment_method::TEXT, 'unspecified')
  ) row_data;

  IF p_granularity = 'daily' THEN
    SELECT COALESCE(jsonb_agg(row_data ORDER BY bucket_start), '[]'::jsonb)
    INTO v_grouped_series
    FROM (
      SELECT
        gs::DATE AS bucket_start,
        to_char(gs::DATE, 'YYYY-MM-DD') AS key,
        to_char(gs::DATE, 'Dy') AS label,
        to_char(gs::DATE, 'DD Mon YYYY') AS full_label,
        COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'income'), 0)::BIGINT AS income_paise,
        COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'expense'), 0)::BIGINT AS expense_paise
      FROM generate_series(p_start, p_end, INTERVAL '1 day') gs
      LEFT JOIN public.transactions t
        ON t.user_id = v_user_id
       AND t.status = 'completed'
       AND t.is_internal_transfer = false
       AND t.transaction_date = gs::DATE
       AND (p_type = 'all' OR t.type = p_type)
       AND (p_category_id IS NULL OR t.category_id = p_category_id)
       AND (
         p_payment_method = 'all'
         OR (p_payment_method = 'unspecified' AND t.payment_method IS NULL)
         OR (t.payment_method::TEXT = p_payment_method)
       )
      GROUP BY gs::DATE
    ) row_data;
  ELSIF p_granularity = 'monthly' THEN
    SELECT COALESCE(jsonb_agg(row_data ORDER BY bucket_start), '[]'::jsonb)
    INTO v_grouped_series
    FROM (
      SELECT
        gs::DATE AS bucket_start,
        to_char(gs::DATE, 'YYYY-MM') AS key,
        to_char(gs::DATE, 'Mon') AS label,
        to_char(gs::DATE, 'FMMonth YYYY') AS full_label,
        COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'income'), 0)::BIGINT AS income_paise,
        COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'expense'), 0)::BIGINT AS expense_paise
      FROM generate_series(date_trunc('month', p_start::TIMESTAMP), date_trunc('month', p_end::TIMESTAMP), INTERVAL '1 month') gs
      LEFT JOIN public.transactions t
        ON t.user_id = v_user_id
       AND t.status = 'completed'
       AND t.is_internal_transfer = false
       AND t.transaction_date BETWEEN GREATEST(p_start, gs::DATE) AND LEAST(p_end, (gs::DATE + INTERVAL '1 month - 1 day')::DATE)
       AND (p_type = 'all' OR t.type = p_type)
       AND (p_category_id IS NULL OR t.category_id = p_category_id)
       AND (
         p_payment_method = 'all'
         OR (p_payment_method = 'unspecified' AND t.payment_method IS NULL)
         OR (t.payment_method::TEXT = p_payment_method)
       )
      GROUP BY gs::DATE
    ) row_data;
  ELSE
    SELECT COALESCE(jsonb_agg(row_data ORDER BY bucket_idx), '[]'::jsonb)
    INTO v_grouped_series
    FROM (
      SELECT
        row_number() OVER (ORDER BY gs)::INTEGER AS bucket_idx,
        to_char(gs::DATE, 'YYYY-MM-DD') || '_' || to_char(LEAST(p_end, (gs::DATE + 6)), 'YYYY-MM-DD') AS key,
        'W' || (row_number() OVER (ORDER BY gs))::TEXT AS label,
        to_char(gs::DATE, 'DD Mon') || ' - ' || to_char(LEAST(p_end, (gs::DATE + 6)), 'DD Mon') AS full_label,
        COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'income'), 0)::BIGINT AS income_paise,
        COALESCE(SUM(t.amount_paise) FILTER (WHERE t.type = 'expense'), 0)::BIGINT AS expense_paise
      FROM generate_series(p_start, p_end, INTERVAL '7 days') gs
      LEFT JOIN public.transactions t
        ON t.user_id = v_user_id
       AND t.status = 'completed'
       AND t.is_internal_transfer = false
       AND t.transaction_date BETWEEN gs::DATE AND LEAST(p_end, (gs::DATE + 6))
       AND (p_type = 'all' OR t.type = p_type)
       AND (p_category_id IS NULL OR t.category_id = p_category_id)
       AND (
         p_payment_method = 'all'
         OR (p_payment_method = 'unspecified' AND t.payment_method IS NULL)
         OR (t.payment_method::TEXT = p_payment_method)
       )
      GROUP BY gs
    ) row_data;
  END IF;

  WITH plan_stats AS (
    SELECT
      ep.id AS emi_plan_id,
      ep.name,
      ep.emi_category,
      ep.monthly_installment_paise,
      ep.total_installments,
      ep.total_loan_paise,
      ep.interest_rate_bps,
      ep.due_day,
      ep.status,
      COALESCE(COUNT(ei.id), 0)::INTEGER AS paid_count,
      COALESCE(SUM(ei.amount_paise), 0)::BIGINT AS paid_total_paise,
      BOOL_OR(ei.installment_key = v_current_month_key) AS is_current_cycle_paid
    FROM public.emi_plans ep
    LEFT JOIN public.emi_installments ei ON ei.emi_plan_id = ep.id
    WHERE ep.user_id = v_user_id
    GROUP BY ep.id
  )
  SELECT jsonb_build_object(
    'period_emi_paid_paise', v_cur_emi_paid,
    'overall_emi_paid_paise', COALESCE((SELECT SUM(paid_total_paise) FROM plan_stats), 0)::BIGINT,
    'active_emi_count', COALESCE((SELECT COUNT(*) FROM plan_stats WHERE status = 'active'), 0)::INTEGER,
    'upcoming_emi_amount_paise', COALESCE((
      SELECT SUM(monthly_installment_paise)
      FROM plan_stats
      WHERE status = 'active' AND NOT COALESCE(is_current_cycle_paid, false)
    ), 0)::BIGINT,
    'unpaid_cycle_count', COALESCE((
      SELECT COUNT(*)
      FROM plan_stats
      WHERE status = 'active' AND NOT COALESCE(is_current_cycle_paid, false)
    ), 0)::INTEGER,
    'pending_installments_count', (
      SELECT CASE
        WHEN BOOL_OR(total_installments IS NOT NULL)
          THEN SUM(CASE WHEN total_installments IS NOT NULL THEN GREATEST(0, total_installments - paid_count) ELSE 0 END)::INTEGER
        ELSE NULL
      END
      FROM plan_stats WHERE status = 'active'
    ),
    -- Accurate principal calculation ONLY when explicit zero-interest (interest_rate_bps = 0) & total_loan_paise set.
    -- Returns NULL whenever any active plan is interest-bearing (> 0) or lacks principal split information.
    'outstanding_principal_paise', (
      SELECT CASE
        WHEN COUNT(*) FILTER (WHERE total_loan_paise IS NOT NULL AND interest_rate_bps = 0) > 0
             AND COUNT(*) FILTER (WHERE interest_rate_bps > 0 OR (total_loan_paise IS NOT NULL AND interest_rate_bps IS NULL)) = 0
          THEN SUM(CASE WHEN total_loan_paise IS NOT NULL AND interest_rate_bps = 0 THEN GREATEST(0, total_loan_paise - paid_total_paise) ELSE 0 END)::BIGINT
        ELSE NULL
      END
      FROM plan_stats WHERE status = 'active'
    ),
    -- Separate remaining scheduled EMI commitment regardless of interest structure
    'remaining_scheduled_paise', (
      SELECT CASE
        WHEN BOOL_OR(total_installments IS NOT NULL)
          THEN SUM(CASE WHEN total_installments IS NOT NULL THEN GREATEST(0, total_installments - paid_count)::BIGINT * monthly_installment_paise ELSE 0 END)::BIGINT
        ELSE NULL
      END
      FROM plan_stats WHERE status = 'active'
    ),
    'emi_to_income_ratio_pct', CASE
      WHEN v_cur_income > 0 THEN ROUND((v_cur_emi_paid::NUMERIC / v_cur_income::NUMERIC) * 100, 1)
      ELSE 0
    END
  )
  INTO v_emi_analysis;

  RETURN jsonb_build_object(
    'range', jsonb_build_object(
      'start', p_start,
      'end', p_end,
      'prev_start', v_prev_start,
      'prev_end', v_prev_end,
      'elapsed_days', v_elapsed_days,
      'granularity', p_granularity
    ),
    'summary', jsonb_build_object(
      'total_income_paise', v_cur_income,
      'total_expenses_paise', v_cur_expenses,
      'net_cash_flow_paise', v_cur_income - v_cur_expenses,
      'prev_income_paise', v_prev_income,
      'prev_expenses_paise', v_prev_expenses,
      'prev_net_cash_flow_paise', v_prev_income - v_prev_expenses,
      'income_change_pct', CASE WHEN v_prev_income <> 0 THEN ROUND(((v_cur_income - v_prev_income)::NUMERIC / ABS(v_prev_income)::NUMERIC) * 100, 1) ELSE NULL END,
      'expense_change_pct', CASE WHEN v_prev_expenses <> 0 THEN ROUND(((v_cur_expenses - v_prev_expenses)::NUMERIC / ABS(v_prev_expenses)::NUMERIC) * 100, 1) ELSE NULL END,
      'net_cash_flow_change_pct', CASE WHEN (v_prev_income - v_prev_expenses) <> 0 THEN ROUND((((v_cur_income - v_cur_expenses) - (v_prev_income - v_prev_expenses))::NUMERIC / ABS(v_prev_income - v_prev_expenses)::NUMERIC) * 100, 1) ELSE NULL END,
      'total_emi_paid_paise', v_cur_emi_paid,
      'average_daily_expense_paise', CASE WHEN v_elapsed_days > 0 THEN ROUND(v_cur_expenses::NUMERIC / v_elapsed_days)::BIGINT ELSE 0 END,
      'total_transactions_count', v_cur_income_count + v_cur_expense_count,
      'income_count', v_cur_income_count,
      'expense_count', v_cur_expense_count,
      'highest_expense', v_highest_tx
    ),
    'grouped_series', v_grouped_series,
    'expense_breakdown', v_expense_breakdown,
    'income_breakdown', v_income_breakdown,
    'payment_methods', v_payment_methods,
    'emi_analysis', v_emi_analysis
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_financial_report(DATE, DATE, DATE, DATE, TEXT, UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_financial_report(DATE, DATE, DATE, DATE, TEXT, UUID, TEXT, TEXT) TO authenticated;
