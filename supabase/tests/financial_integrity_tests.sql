-- ============================================================================
-- financial_integrity_tests.sql
-- FinTrack EMI Monotonic Numbering, Principal vs Scheduled, Reporting & Migration Suite
-- Execution: Non-destructive (BEGIN ... SET CONSTRAINTS ALL IMMEDIATE ... ROLLBACK)
-- ============================================================================

BEGIN;

DO $$
BEGIN
  IF current_setting('plpgsql.check_asserts', true) IS DISTINCT FROM 'on' THEN
    PERFORM set_config('plpgsql.check_asserts', 'on', true);
  END IF;
  ASSERT current_setting('plpgsql.check_asserts') = 'on';
END
$$;

DO $$
DECLARE
  v_user UUID := '33333333-3333-4333-8333-333333333333';
  v_food_cat UUID;
  v_salary_cat UUID;
  v_parents_cat UUID;
  v_upi_id UUID;
  v_res1 JSONB;
  v_res2 JSONB;
  v_res3 JSONB;
  v_res4 JSONB;
  v_res5 JSONB;
  v_plan_zero_int UUID;
  v_plan_int_bearing UUID;
  v_inst1_id UUID;
  v_inst2_id UUID;
  v_inst3_id UUID;
  v_dash JSONB;
  v_report JSONB;
  v_empty_report JSONB;
  v_zero_inc_report JSONB;
  v_pm_report JSONB;
  v_legacy_payload JSONB;
  v_import_1 JSONB;
  v_import_2 JSONB;
  v_caught BOOLEAN;
  v_pre_cloud_tx_id UUID;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data, aud, role)
  VALUES (v_user, 'finance@test.local', '{"display_name":"Finance Tester"}'::jsonb, 'authenticated', 'authenticated')
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO v_food_cat FROM public.categories WHERE user_id = v_user AND slug = 'food';
  SELECT id INTO v_salary_cat FROM public.categories WHERE user_id = v_user AND slug = 'salary';
  SELECT id INTO v_parents_cat FROM public.categories WHERE user_id = v_user AND slug = 'parents';

  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user::text, 'role', 'authenticated')::text, true);

  -- Initial opening balance = Rs. 10,000.00 (1,000,000 paise)
  UPDATE public.profiles SET initial_opening_balance_paise = 1000000 WHERE id = v_user;

  -- Prior month (Nov 2026): Income +5,000, Expense -1,000 -> Nov Closing / Dec Opening = 1,400,000 paise
  INSERT INTO public.transactions (user_id, category_id, type, amount_paise, transaction_date, payment_method, status)
  VALUES
    (v_user, v_salary_cat, 'income', 500000, '2026-11-01', 'bank_transfer', 'completed'),
    (v_user, v_food_cat, 'expense', 100000, '2026-11-10', 'cash', 'completed');

  -- Dec 2026: Salary +15,000, Food -500 (UPI), Pending expense 9,000 (excluded), Internal transfer 3,000 (excluded)
  INSERT INTO public.transactions (user_id, category_id, type, amount_paise, transaction_date, payment_method, status, is_internal_transfer)
  VALUES
    (v_user, v_salary_cat, 'income', 1500000, '2026-12-01', 'bank_transfer', 'completed', false),
    (v_user, v_food_cat, 'expense', 50000, '2026-12-02', 'upi', 'completed', false),
    (v_user, v_food_cat, 'expense', 900000, '2026-12-03', 'credit_card', 'pending', false),
    (v_user, v_food_cat, 'expense', 300000, '2026-12-04', 'bank_transfer', 'completed', true);

  -- --------------------------------------------------------------------------
  -- EMI Tests 1-4: Permanent Monotonic Numbering across First, Middle & Latest Reversals
  -- --------------------------------------------------------------------------
  -- Create 4-installment zero-interest loan (interest_rate_bps = 0, principal = 800,000, monthly = 200,000)
  v_res1 := public.create_emi_and_record_first_payment(
    'Laptop Zero Interest'::TEXT,
    'Laptop'::TEXT,
    v_parents_cat::UUID,
    200000::BIGINT,
    '2026-10'::TEXT,
    '2026-10-05'::DATE,
    4::INTEGER,
    800000::BIGINT,
    0::INTEGER,
    5::SMALLINT,
    'Inst 1'::TEXT,
    'upi'::public.payment_method_enum,
    'idem-create-laptop'::TEXT
  );
  v_plan_zero_int := (v_res1 -> 'emi_plan' ->> 'id')::UUID;
  v_inst1_id := (v_res1 -> 'installment' ->> 'id')::UUID;
  ASSERT (v_res1 -> 'installment' ->> 'installment_number')::INTEGER = 1;

  -- Idempotent replay returns exact match
  ASSERT (public.create_emi_and_record_first_payment(
    'Laptop Zero Interest'::TEXT,
    'Laptop'::TEXT,
    v_parents_cat::UUID,
    200000::BIGINT,
    '2026-10'::TEXT,
    '2026-10-05'::DATE,
    4::INTEGER,
    800000::BIGINT,
    0::INTEGER,
    5::SMALLINT,
    'Inst 1'::TEXT,
    'upi'::public.payment_method_enum,
    'idem-create-laptop'::TEXT
  ) ->> 'idempotent_replay')::BOOLEAN = true;

  -- Same idempotency key with DIFFERENT payload MUST raise 23505
  v_caught := false;
  BEGIN
    PERFORM public.create_emi_and_record_first_payment(
      'Different Name'::TEXT,
      'Laptop'::TEXT,
      v_parents_cat::UUID,
      200000::BIGINT,
      '2026-10'::TEXT,
      '2026-10-05'::DATE,
      4::INTEGER,
      800000::BIGINT,
      0::INTEGER,
      5::SMALLINT,
      'Inst 1'::TEXT,
      'upi'::public.payment_method_enum,
      'idem-create-laptop'::TEXT
    );
  EXCEPTION WHEN unique_violation THEN
    v_caught := true;
  END;
  ASSERT v_caught, 'Expected 23505 for mismatched payload with same idempotency key';

  -- Pay #2 ('2026-11') and #3 ('2026-12')
  v_res2 := public.record_emi_payment(
    v_plan_zero_int::UUID,
    '2026-11'::TEXT,
    '2026-11-05'::DATE,
    200000::BIGINT,
    'Inst 2'::TEXT,
    'upi'::public.payment_method_enum,
    'idem-pay-2'::TEXT
  );
  v_inst2_id := (v_res2 -> 'installment' ->> 'id')::UUID;
  ASSERT (v_res2 -> 'installment' ->> 'installment_number')::INTEGER = 2;

  v_res3 := public.record_emi_payment(
    v_plan_zero_int::UUID,
    '2026-12'::TEXT,
    '2026-12-05'::DATE,
    200000::BIGINT,
    'Inst 3'::TEXT,
    'upi'::public.payment_method_enum,
    'idem-pay-3'::TEXT
  );
  v_inst3_id := (v_res3 -> 'installment' ->> 'id')::UUID;
  ASSERT (v_res3 -> 'installment' ->> 'installment_number')::INTEGER = 3;

  -- Reverse MIDDLE (#2), LATEST (#3), and FIRST (#1) -> next payment MUST get #4, #5, etc. permanently!
  PERFORM public.reverse_emi_payment(v_inst2_id::UUID, NULL::UUID);
  PERFORM public.reverse_emi_payment(v_inst3_id::UUID, NULL::UUID);
  PERFORM public.reverse_emi_payment(v_inst1_id::UUID, NULL::UUID);
  ASSERT (SELECT next_installment_number FROM public.emi_plans WHERE id = v_plan_zero_int) = 4,
    'Permanent monotonic counter did not remain at 4 after reversing 1, 2, and 3';

  -- Next payment receives #4
  v_res4 := public.record_emi_payment(
    v_plan_zero_int::UUID,
    '2026-12'::TEXT,
    '2026-12-05'::DATE,
    200000::BIGINT,
    'Inst 4'::TEXT,
    'upi'::public.payment_method_enum,
    'idem-pay-4'::TEXT
  );
  ASSERT (v_res4 -> 'installment' ->> 'installment_number')::INTEGER = 4,
    'Expected permanent monotonic installment_number = 4';

  -- Duplicate installment key MUST raise 23505
  v_caught := false;
  BEGIN
    PERFORM public.record_emi_payment(
      v_plan_zero_int::UUID,
      '2026-12'::TEXT,
      '2026-12-06'::DATE
    );
  EXCEPTION WHEN unique_violation THEN
    v_caught := true;
  END;
  ASSERT v_caught, 'Duplicate monthly EMI key allowed';

  -- --------------------------------------------------------------------------
  -- Reporting Tests (Carry-Forward, Exclusions, Principal vs Remaining Scheduled, Filters)
  -- --------------------------------------------------------------------------
  -- Dec 2026 Dashboard:
  -- Prior opening = 1,000,000 + 500,000 - 100,000 = 1,400,000 paise
  -- Dec Completed non-transfer Income = 1,500,000; Expenses = 50,000 (food) + 200,000 (EMI) = 250,000
  -- Closing/Available = 1,400,000 + 1,500,000 - 250,000 = 2,650,000 paise
  v_dash := public.get_dashboard_summary(2026::INTEGER, 12::INTEGER);
  ASSERT (v_dash ->> 'opening_balance_paise')::BIGINT = 1400000, 'Opening carry-forward mismatch';
  ASSERT (v_dash ->> 'total_income_paise')::BIGINT = 1500000, 'Dashboard income mismatch';
  ASSERT (v_dash ->> 'total_expenses_paise')::BIGINT = 250000, 'Dashboard expense mismatch (pending/transfer leaked)';
  ASSERT (v_dash ->> 'available_balance_paise')::BIGINT = 2650000, 'Available balance mismatch';

  -- Report with ONLY zero-interest loan active (4 installments, 1 paid = 200,000; 3 remaining = 600,000; principal remaining = 600,000)
  v_report := public.get_financial_report(
    '2026-12-01'::DATE,
    '2026-12-31'::DATE,
    '2026-11-01'::DATE,
    '2026-11-30'::DATE,
    'all'::TEXT,
    NULL::UUID,
    'all'::TEXT,
    'weekly'::TEXT
  );
  ASSERT (v_report -> 'summary' ->> 'total_emi_paid_paise')::BIGINT = 200000, 'Report period EMI paid mismatch';
  ASSERT (v_report -> 'summary' ->> 'total_expenses_paise')::BIGINT = 250000, 'Report double-counted EMI or leaked pending';
  ASSERT (v_report -> 'emi_analysis' ->> 'outstanding_principal_paise')::BIGINT = 600000, 'Zero-interest principal remaining mismatch';
  ASSERT (v_report -> 'emi_analysis' ->> 'remaining_scheduled_paise')::BIGINT = 600000, 'Remaining scheduled EMI mismatch';

  -- Now add an interest-bearing loan (14.00% = 1400 bps, total_loan = 1,000,000, monthly = 100,000, 12 months)
  v_res5 := public.create_emi_and_record_first_payment(
    'Bike Interest Loan'::TEXT,
    'Bike'::TEXT,
    v_parents_cat::UUID,
    100000::BIGINT,
    '2026-12'::TEXT,
    '2026-12-06'::DATE,
    12::INTEGER,
    1000000::BIGINT,
    1400::INTEGER,
    6::SMALLINT,
    'Bike Dec'::TEXT,
    'upi'::public.payment_method_enum,
    'idem-create-bike'::TEXT
  );
  v_plan_int_bearing := (v_res5 -> 'emi_plan' ->> 'id')::UUID;

  v_report := public.get_financial_report(
    '2026-12-01'::DATE,
    '2026-12-31'::DATE,
    NULL::DATE,
    NULL::DATE,
    'all'::TEXT,
    NULL::UUID,
    'all'::TEXT,
    'daily'::TEXT
  );
  -- Interest-bearing loan lacks principal split -> outstanding_principal_paise MUST be NULL (never subtract full EMI from principal!)
  ASSERT (v_report -> 'emi_analysis' ->> 'outstanding_principal_paise') IS NULL,
    'outstanding_principal_paise MUST be NULL when interest-bearing plans exist without amortization split';
  -- Remaining scheduled payments = (3 * 200,000) + (11 * 100,000) = 1,700,000 paise
  ASSERT (v_report -> 'emi_analysis' ->> 'remaining_scheduled_paise')::BIGINT = 1700000,
    'remaining_scheduled_paise mismatch with multiple active EMIs';

  -- Payment method filter test ('upi': food 50,000 + Laptop 200,000 + Bike 100,000 = 350,000)
  v_pm_report := public.get_financial_report(
    '2026-12-01'::DATE,
    '2026-12-31'::DATE,
    NULL::DATE,
    NULL::DATE,
    'all'::TEXT,
    NULL::UUID,
    'upi'::TEXT,
    'weekly'::TEXT
  );
  ASSERT (v_pm_report -> 'summary' ->> 'total_expenses_paise')::BIGINT = 350000, 'Payment method UPI filter mismatch';

  -- Empty period test (2025-01-01..2025-01-31)
  v_empty_report := public.get_financial_report(
    '2025-01-01'::DATE,
    '2025-01-31'::DATE,
    NULL::DATE,
    NULL::DATE,
    'all'::TEXT,
    NULL::UUID,
    'all'::TEXT,
    'weekly'::TEXT
  );
  ASSERT (v_empty_report -> 'summary' ->> 'total_income_paise')::BIGINT = 0;
  ASSERT (v_empty_report -> 'summary' ->> 'total_expenses_paise')::BIGINT = 0;
  ASSERT (v_empty_report -> 'summary' ->> 'average_daily_expense_paise')::BIGINT = 0;

  -- Zero-income EMI burden test (2026-12 filtered to 'expense' only -> total_income = 0 -> emi_to_income_ratio_pct = 0)
  v_zero_inc_report := public.get_financial_report(
    '2026-12-01'::DATE,
    '2026-12-31'::DATE,
    NULL::DATE,
    NULL::DATE,
    'expense'::TEXT,
    NULL::UUID,
    'all'::TEXT,
    'weekly'::TEXT
  );
  ASSERT (v_zero_inc_report -> 'summary' ->> 'total_income_paise')::BIGINT = 0;
  ASSERT (v_zero_inc_report -> 'emi_analysis' ->> 'emi_to_income_ratio_pct')::NUMERIC = 0;

  -- --------------------------------------------------------------------------
  -- Legacy Migration Tests (All 9 Required Cases)
  -- --------------------------------------------------------------------------
  
PERFORM public.clear_user_financial_data(true::BOOLEAN);

-- Refresh category UUIDs after reset
SELECT id INTO v_food_cat
FROM public.categories
WHERE user_id = v_user
AND slug = 'food';

SELECT id INTO v_salary_cat
FROM public.categories
WHERE user_id = v_user
AND slug = 'salary';

SELECT id INTO v_parents_cat
FROM public.categories
WHERE user_id = v_user
AND slug = 'parents';

ASSERT v_food_cat IS NOT NULL,
  'Food category missing after reset';

ASSERT v_salary_cat IS NOT NULL,
  'Salary category missing after reset';

ASSERT v_parents_cat IS NOT NULL,
  'Parents category missing after reset';

-- Create 1 pre-existing cloud transaction
UPDATE public.profiles
SET initial_opening_balance_paise = 77700
WHERE id = v_user;


  -- Verify authenticated context remains intact and clear deleted EMI/installment UUIDs
  ASSERT auth.uid() = v_user,
    format('auth.uid() mismatch after clear_user_financial_data: expected %s, got %s', v_user, auth.uid());

  v_plan_zero_int := NULL;
  v_plan_int_bearing := NULL;
  v_inst1_id := NULL;
  v_inst2_id := NULL;
  v_inst3_id := NULL;

  -- Refresh cached category UUIDs immediately after reset/reseed
  SELECT id INTO v_food_cat
  FROM public.categories
  WHERE user_id = v_user AND slug = 'food' AND type = 'expense' AND is_archived = false;

  SELECT id INTO v_salary_cat
  FROM public.categories
  WHERE user_id = v_user AND slug = 'salary' AND type = 'income' AND is_archived = false;

  SELECT id INTO v_parents_cat
  FROM public.categories
  WHERE user_id = v_user AND slug = 'parents' AND type = 'expense' AND is_archived = false;

  ASSERT v_food_cat IS NOT NULL AND v_salary_cat IS NOT NULL AND v_parents_cat IS NOT NULL,
    'Refreshed default categories missing after clear_user_financial_data(true)';


  -- Verify authenticated context remains intact and clear deleted EMI/installment UUIDs
  ASSERT auth.uid() = v_user,
    format('auth.uid() mismatch after clear_user_financial_data: expected %s, got %s', v_user, auth.uid());

  v_plan_zero_int := NULL;
  v_plan_int_bearing := NULL;
  v_inst1_id := NULL;
  v_inst2_id := NULL;
  v_inst3_id := NULL;

  -- Refresh cached category UUIDs immediately after reset/reseed
  SELECT id INTO v_food_cat
  FROM public.categories
  WHERE user_id = v_user AND slug = 'food' AND type = 'expense' AND is_archived = false;

  SELECT id INTO v_salary_cat
  FROM public.categories
  WHERE user_id = v_user AND slug = 'salary' AND type = 'income' AND is_archived = false;

  SELECT id INTO v_parents_cat
  FROM public.categories
  WHERE user_id = v_user AND slug = 'parents' AND type = 'expense' AND is_archived = false;

  ASSERT v_food_cat IS NOT NULL AND v_salary_cat IS NOT NULL AND v_parents_cat IS NOT NULL,
    'Refreshed default categories missing after clear_user_financial_data(true)';

  -- Create 1 pre-existing cloud transaction & opening balance to verify Existing Cloud Data Protection
  UPDATE public.profiles SET initial_opening_balance_paise = 77700 WHERE id = v_user;
  INSERT INTO public.transactions (user_id, category_id, type, amount_paise, transaction_date, note, payment_method)
  VALUES (v_user, v_food_cat, 'expense', 12000, '2026-12-01', 'Existing cloud coffee', 'upi')
  RETURNING id INTO v_pre_cloud_tx_id;

  -- Invalid payload test (non-positive amount MUST abort & rollback without partial categories/EMIs)
  v_caught := false;
  BEGIN
    PERFORM public.import_legacy_financial_data(
      jsonb_build_object(
        'categories', jsonb_build_array(jsonb_build_object('id', 'cat_bad', 'name', 'BadCat', 'type', 'expense', 'expenseGroup', 'variable')),
        'emis', jsonb_build_array(),
        'transactions', jsonb_build_array(jsonb_build_object('id', 'tx_bad', 'type', 'expense', 'categoryId', 'cat_bad', 'amountPaise', 0, 'date', '2026-12-01'))
      )::JSONB,
      'idem-invalid-payload'::TEXT,
      false::BOOLEAN
    );
  EXCEPTION WHEN check_violation THEN
    v_caught := true;
  END;
  ASSERT v_caught, 'Invalid legacy payload did not raise check_violation';
  ASSERT NOT EXISTS (SELECT 1 FROM public.categories WHERE user_id = v_user AND name = 'BadCat'),
    'Partial category leaked after invalid legacy payload rollback!';

  -- Comprehensive valid legacy payload:
  -- - Default & custom categories
  -- - Existing EMI plan + 1 installment history + linked EMI tx
  -- - Pending tx & internal transfer
  -- - Normal income + expense
  v_legacy_payload := jsonb_build_object(
    'user', jsonb_build_object('name', 'Legacy Owner', 'initialOpeningBalancePaise', 500000),
    'categories', jsonb_build_array(
      jsonb_build_object('id', 'salary', 'name', 'Salary', 'type', 'income', 'icon', 'Briefcase', 'isDefault', true, 'sortOrder', 1),
      jsonb_build_object('id', 'cat_custom_pet', 'name', 'Pet Care', 'type', 'expense', 'expenseGroup', 'variable', 'icon', 'Tag', 'isDefault', false, 'sortOrder', 20)
    ),
    'emis', jsonb_build_array(
      jsonb_build_object(
        'id', 'emi_legacy_1',
        'name', 'Phone EMI',
        'emiCategory', 'Phone',
        'categoryId', 'parents',
        'monthlyInstallmentPaise', 150000,
        'totalInstallments', 6,
        'totalLoanPaise', 900000,
        'startDate', '2026-11-05',
        'dueDay', 5,
        'status', 'active',
        'payments', jsonb_build_array(
          jsonb_build_object('id', 'p1', 'installmentKey', '2026-11', 'installmentNumber', 1, 'amountPaise', 150000, 'paidDate', '2026-11-05', 'transactionId', 'tx_leg_emi1')
        )
      )
    ),
    'transactions', jsonb_build_array(
      jsonb_build_object('id', 'tx_leg_inc', 'type', 'income', 'categoryId', 'salary', 'amountPaise', 2500000, 'date', '2026-12-01', 'paymentMethod', 'bank_transfer'),
      jsonb_build_object('id', 'tx_leg_exp', 'type', 'expense', 'categoryId', 'cat_custom_pet', 'amountPaise', 45000, 'date', '2026-12-02', 'paymentMethod', 'upi'),
      jsonb_build_object('id', 'tx_leg_emi1', 'type', 'expense', 'categoryId', 'parents', 'amountPaise', 150000, 'date', '2026-11-05', 'emiId', 'emi_legacy_1', 'emiInstallmentKey', '2026-11', 'paymentMethod', 'upi'),
      jsonb_build_object('id', 'tx_leg_pend', 'type', 'expense', 'categoryId', 'cat_custom_pet', 'amountPaise', 80000, 'date', '2026-12-04', 'status', 'pending'),
      jsonb_build_object('id', 'tx_leg_xfer', 'type', 'expense', 'categoryId', 'cat_custom_pet', 'amountPaise', 500000, 'date', '2026-12-04', 'isInternalTransfer', true)
    )
  );

  v_import_1 := public.import_legacy_financial_data(
    v_legacy_payload::JSONB,
    'legacy-run-1'::TEXT,
    false::BOOLEAN
  );
  ASSERT (v_import_1 ->> 'idempotent_replay')::BOOLEAN = false;
  ASSERT (v_import_1 -> 'summary' ->> 'transactions_imported')::INTEGER = 5;
  ASSERT (v_import_1 -> 'summary' ->> 'emi_plans_imported')::INTEGER = 1;
  ASSERT (v_import_1 -> 'summary' ->> 'emi_installments_imported')::INTEGER = 1;
  -- Completed non-transfer sums only: income = 2,500,000; expenses = 45,000 + 150,000 = 195,000
  ASSERT (v_import_1 -> 'summary' ->> 'imported_income_paise')::BIGINT = 2500000;
  ASSERT (v_import_1 -> 'summary' ->> 'imported_expenses_paise')::BIGINT = 195000;

  -- Existing cloud protection check: pre-existing tx AND non-zero opening balance (77700) stayed untouched!
  ASSERT EXISTS (SELECT 1 FROM public.transactions WHERE id = v_pre_cloud_tx_id),
    'Pre-existing cloud transaction was lost during legacy migration!';
  ASSERT (SELECT initial_opening_balance_paise FROM public.profiles WHERE id = v_user) = 77700,
    'Existing non-zero cloud opening balance was overwritten when p_replace_opening_balance = false!';

  -- Replay same key + same payload -> idempotent replay
  v_import_2 := public.import_legacy_financial_data(
    v_legacy_payload::JSONB,
    'legacy-run-1'::TEXT,
    false::BOOLEAN
  );
  ASSERT (v_import_2 ->> 'idempotent_replay')::BOOLEAN = true;
  ASSERT (SELECT COUNT(*) FROM public.transactions WHERE user_id = v_user) = 6,
    'Duplicate transactions inserted on replay (expected 1 pre-existing + 5 imported = 6)';

  -- Same idempotency key + DIFFERENT payload -> MUST raise 23505!
  v_caught := false;
  BEGIN
    PERFORM public.import_legacy_financial_data(
      jsonb_set(v_legacy_payload, '{user,name}', '"Tampered"'::jsonb)::JSONB,
      'legacy-run-1'::TEXT,
      false::BOOLEAN
    );
  EXCEPTION WHEN unique_violation THEN
    v_caught := true;
  END;
  ASSERT v_caught, 'Different payload with same legacy idempotency key was not rejected!';

  SET CONSTRAINTS ALL IMMEDIATE;
  RAISE NOTICE 'ALL FINANCIAL INTEGRITY, REPORTING & LEGACY MIGRATION TESTS PASSED.';
END
$$;

ROLLBACK;
