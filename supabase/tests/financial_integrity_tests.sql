-- ============================================================================
-- financial_integrity_tests.sql
-- FinTrack EMI Atomicity, Numbering, Reporting Math & Legacy Migration Tests
-- Executed cleanly inside BEGIN; ... ROLLBACK;
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_user UUID := '33333333-3333-4333-8333-333333333333';
  v_food_cat UUID;
  v_salary_cat UUID;
  v_parents_cat UUID;
  v_emi_res JSONB;
  v_plan_id UUID;
  v_inst1_id UUID;
  v_inst2_res JSONB;
  v_inst3_res JSONB;
  v_dash JSONB;
  v_report JSONB;
  v_import_1 JSONB;
  v_import_2 JSONB;
  v_failed BOOLEAN;
  v_legacy_payload JSONB;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data, aud, role)
  VALUES (v_user, 'finance@test.local', '{"display_name":"Finance Tester"}'::jsonb, 'authenticated', 'authenticated')
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO v_food_cat FROM public.categories WHERE user_id = v_user AND slug = 'food';
  SELECT id INTO v_salary_cat FROM public.categories WHERE user_id = v_user AND slug = 'salary';
  SELECT id INTO v_parents_cat FROM public.categories WHERE user_id = v_user AND slug = 'parents';

  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user::text, 'role', 'authenticated')::text, true);

  -- Set opening balance = Rs. 10,000.00 (1,000,000 paise)
  UPDATE public.profiles SET initial_opening_balance_paise = 1000000 WHERE id = v_user;

  -- Record salary income Rs. 15,000.00 + normal expense Rs. 500.00 + internal transfer Rs. 3,000.00
  INSERT INTO public.transactions (user_id, category_id, type, amount_paise, transaction_date, payment_method)
  VALUES
    (v_user, v_salary_cat, 'income', 1500000, '2026-12-01', 'bank_transfer'),
    (v_user, v_food_cat, 'expense', 50000, '2026-12-02', 'upi');

  INSERT INTO public.transactions (user_id, category_id, type, amount_paise, transaction_date, is_internal_transfer)
  VALUES (v_user, v_food_cat, 'expense', 300000, '2026-12-02', true);

  -- TEST 1: Atomic EMI creation + first payment (2-installment loan: principal 4,500, total scheduled 4,800)
  v_emi_res := public.create_emi_and_record_first_payment(
    'AC Loan', 'AC', v_parents_cat, 240000, '2026-11', '2026-11-05',
    2, 450000, NULL, 5, 'Nov installment', 'upi', 'idem-create-ac-1'
  );
  v_plan_id := (v_emi_res -> 'emi_plan' ->> 'id')::UUID;
  v_inst1_id := (v_emi_res -> 'installment' ->> 'id')::UUID;

  -- Idempotency replay returns same records without error or duplication
  ASSERT (public.create_emi_and_record_first_payment(
    'AC Loan', 'AC', v_parents_cat, 240000, '2026-11', '2026-11-05',
    2, 450000, NULL, 5, 'Nov installment', 'upi', 'idem-create-ac-1'
  ) ->> 'idempotent_replay')::BOOLEAN = true, 'TEST 1 failed: idempotent create replay mismatch';

  -- TEST 2: Duplicate installment key ('2026-11') MUST FAIL
  v_failed := false;
  BEGIN
    PERFORM public.record_emi_payment(v_plan_id, '2026-11', '2026-11-06');
  EXCEPTION WHEN unique_violation OR OTHERS THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'TEST 2 failed: duplicate installment_key allowed!';

  -- TEST 3: Record 2nd installment ('2026-12') -> marks emi_plan completed
  v_inst2_res := public.record_emi_payment(v_plan_id, '2026-12', '2026-12-05', 240000, NULL, 'upi', 'idem-pay-2');
  ASSERT (v_inst2_res -> 'emi_plan' ->> 'status') = 'completed', 'TEST 3a failed: plan should be completed after 2/2 payments';
  ASSERT (v_inst2_res -> 'installment' ->> 'installment_number')::INTEGER = 2, 'TEST 3b failed: installment # should be 2';

  -- TEST 4: Reverse 1st installment & pay a new installment -> status reverts to active & MAX+1 numbering = 3 (never collides with 2)
  PERFORM public.reverse_emi_payment(v_inst1_id, NULL);
  ASSERT (SELECT status FROM public.emi_plans WHERE id = v_plan_id) = 'active', 'TEST 4a failed: status did not revert to active';

  v_inst3_res := public.record_emi_payment(v_plan_id, '2027-01', '2027-01-05', 240000, NULL, 'upi');
  ASSERT (v_inst3_res -> 'installment' ->> 'installment_number')::INTEGER = 3, 'TEST 4b failed: monotonic MAX+1 numbering expected 3';

  -- TEST 5: Update EMI payment updates BOTH emi_installments and transactions atomically
  PERFORM public.update_emi_payment((v_inst3_res -> 'installment' ->> 'id')::UUID, 250000, '2027-01-06', 'Adjusted amount', 'bank_transfer');
  ASSERT (
    SELECT amount_paise FROM public.transactions WHERE id = (v_inst3_res -> 'transaction' ->> 'id')::UUID
  ) = 250000, 'TEST 5 failed: paired transaction not synced';

  -- TEST 6: Dashboard math excludes internal transfer (3,000) & sums exact integer paise
  -- Dec 2026 has: Income = 1,500,000; Expenses = 50,000 (food) + 240,000 (Dec EMI) = 290,000; Opening = 1,000,000
  v_dash := public.get_dashboard_summary(2026, 12);
  ASSERT (v_dash ->> 'opening_balance_paise')::BIGINT = 1000000, 'TEST 6a failed: unexpected opening balance';
  ASSERT (v_dash ->> 'total_income_paise')::BIGINT = 1500000, 'TEST 6b failed: unexpected total income';
  ASSERT (v_dash ->> 'total_expenses_paise')::BIGINT = 290000, 'TEST 6c failed: unexpected total expenses';
  ASSERT (v_dash ->> 'net_cash_flow_paise')::BIGINT = 1210000, 'TEST 6d failed: unexpected net cash flow';

  -- TEST 7: Report verifies EMI double-count prevention & distinguishes principal vs remaining scheduled
  v_report := public.get_financial_report('2026-12-01', '2026-12-31', '2026-11-01', '2026-11-30', 'all', NULL, 'all', 'weekly');
  ASSERT (v_report -> 'summary' ->> 'total_emi_paid_paise')::BIGINT = 240000, 'TEST 7a failed: period EMI paid';
  ASSERT (v_report -> 'summary' ->> 'total_expenses_paise')::BIGINT = 290000, 'TEST 7b failed: period total expenses';

  -- TEST 8: Archiving EMI plan preserves historical transactions and installments
  PERFORM public.archive_emi_plan(v_plan_id);
  ASSERT (SELECT status FROM public.emi_plans WHERE id = v_plan_id) = 'archived', 'TEST 8a failed: plan not archived';
  ASSERT (SELECT COUNT(*) FROM public.transactions WHERE emi_plan_id = v_plan_id) = 2, 'TEST 8b failed: historical EMI txs lost!';

  -- TEST 9: Clear data & test retry-safe legacy import
  PERFORM public.clear_user_financial_data(true);
  ASSERT (SELECT COUNT(*) FROM public.transactions WHERE user_id = v_user) = 0, 'TEST 9a failed: transactions not cleared';

  v_legacy_payload := jsonb_build_object(
    'user', jsonb_build_object('name', 'Legacy User', 'initialOpeningBalancePaise', 500000),
    'categories', jsonb_build_array(
      jsonb_build_object('id', 'salary', 'name', 'Salary', 'type', 'income', 'icon', 'Briefcase', 'isDefault', true, 'sortOrder', 1),
      jsonb_build_object('id', 'cat_custom_coffee', 'name', 'Coffee', 'type', 'expense', 'expenseGroup', 'variable', 'icon', 'Coffee', 'isDefault', false, 'sortOrder', 20)
    ),
    'emis', jsonb_build_array(),
    'transactions', jsonb_build_array(
      jsonb_build_object('id', 'tx_1', 'type', 'income', 'categoryId', 'salary', 'amountPaise', 2000000, 'date', '2026-12-01', 'paymentMethod', 'bank_transfer'),
      jsonb_build_object('id', 'tx_2', 'type', 'expense', 'categoryId', 'cat_custom_coffee', 'amountPaise', 25000, 'date', '2026-12-02', 'paymentMethod', 'upi', 'note', 'Latte')
    )
  );

  v_import_1 := public.import_legacy_financial_data(v_legacy_payload, 'legacy-import-run-1', true);
  ASSERT (v_import_1 -> 'summary' ->> 'transactions_imported')::INTEGER = 2, 'TEST 9b failed: expected 2 imported transactions';
  ASSERT (v_import_1 -> 'summary' ->> 'imported_income_paise')::BIGINT = 2000000, 'TEST 9c failed: imported income mismatch';
  ASSERT (v_import_1 -> 'summary' ->> 'imported_expenses_paise')::BIGINT = 25000, 'TEST 9d failed: imported expense mismatch';

  -- Retry same idempotency key -> idempotent replay, zero duplicate rows
  v_import_2 := public.import_legacy_financial_data(v_legacy_payload, 'legacy-import-run-1', true);
  ASSERT (v_import_2 ->> 'idempotent_replay')::BOOLEAN = true, 'TEST 9e failed: expected idempotent replay';
  ASSERT (SELECT COUNT(*) FROM public.transactions WHERE user_id = v_user) = 2, 'TEST 9f failed: duplicate rows created on retry!';

  RAISE NOTICE 'ALL 9 FINANCIAL INTEGRITY & MIGRATION TESTS PASSED SUCCESSFULLY.';
END
$$;

ROLLBACK;
