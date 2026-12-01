-- ============================================================================
-- database_security_tests.sql
-- FinTrack RLS, Cross-User Isolation, Privilege & RPC Guard Verification Script
-- Run inside a rolled-back transaction in Supabase SQL Editor or psql:
-- Every test runs inside BEGIN; ... ROLLBACK; leaving zero test artifacts.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_user_a UUID := '11111111-1111-4111-8111-111111111111';
  v_user_b UUID := '22222222-2222-4222-8222-222222222222';
  v_cat_a_exp UUID;
  v_cat_a_inc UUID;
  v_cat_b_exp UUID;
  v_tx_a UUID;
  v_emi_a UUID;
  v_inst_a UUID;
  v_res JSONB;
  v_count INTEGER;
  v_failed BOOLEAN;
BEGIN
  -- Setup synthetic auth.users rows as superuser (triggers profile + default category seeding)
  INSERT INTO auth.users (id, email, raw_user_meta_data, aud, role)
  VALUES
    (v_user_a, 'usera@test.local', '{"display_name":"User A"}'::jsonb, 'authenticated', 'authenticated'),
    (v_user_b, 'userb@test.local', '{"display_name":"User B"}'::jsonb, 'authenticated', 'authenticated')
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO v_cat_a_exp FROM public.categories WHERE user_id = v_user_a AND slug = 'food';
  SELECT id INTO v_cat_a_inc FROM public.categories WHERE user_id = v_user_a AND slug = 'salary';
  SELECT id INTO v_cat_b_exp FROM public.categories WHERE user_id = v_user_b AND slug = 'food';

  ASSERT v_cat_a_exp IS NOT NULL, 'Expected User A default food category';
  ASSERT v_cat_b_exp IS NOT NULL, 'Expected User B default food category';

  -- Simulate authenticated User A context
  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);

  -- TEST 1: User A can insert a valid expense transaction under own expense category
  INSERT INTO public.transactions (user_id, category_id, type, amount_paise, transaction_date, note)
  VALUES (v_user_a, v_cat_a_exp, 'expense', 25000, '2026-12-02', 'Lunch')
  RETURNING id INTO v_tx_a;
  ASSERT v_tx_a IS NOT NULL, 'TEST 1 failed';

  -- TEST 2: Ambiguous category type mismatch MUST FAIL (expense tx referencing income category)
  v_failed := false;
  BEGIN
    INSERT INTO public.transactions (user_id, category_id, type, amount_paise, transaction_date)
    VALUES (v_user_a, v_cat_a_inc, 'expense', 10000, '2026-12-02');
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'TEST 2 failed: expense transaction allowed with income category!';

  -- TEST 3: Cross-user FK attachment MUST FAIL (User A referencing User B category_id)
  v_failed := false;
  BEGIN
    INSERT INTO public.transactions (user_id, category_id, type, amount_paise, transaction_date)
    VALUES (v_user_a, v_cat_b_exp, 'expense', 10000, '2026-12-02');
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'TEST 3 failed: User A attached User B category_id!';

  -- TEST 4: Direct client INSERT/DELETE on emi_installments MUST FAIL (REVOKE + RLS)
  v_failed := false;
  BEGIN
    INSERT INTO public.emi_installments (user_id, emi_plan_id, transaction_id, installment_key, installment_number, amount_paise, paid_date)
    VALUES (v_user_a, gen_random_uuid(), v_tx_a, '2026-12', 1, 10000, '2026-12-02');
  EXCEPTION WHEN insufficient_privilege OR OTHERS THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'TEST 4 failed: direct client insert on emi_installments succeeded!';

  -- TEST 5: Direct client INSERT of EMI-linked transaction bypassing RPC MUST FAIL
  v_res := public.create_emi_and_record_first_payment(
    'AC Loan', 'AC', v_cat_a_exp, 240000, '2026-12', '2026-12-02', 6, 1440000
  );
  v_emi_a := (v_res -> 'emi_plan' ->> 'id')::UUID;
  v_inst_a := (v_res -> 'installment' ->> 'id')::UUID;

  v_failed := false;
  BEGIN
    INSERT INTO public.transactions (user_id, category_id, emi_plan_id, emi_installment_key, type, amount_paise, transaction_date)
    VALUES (v_user_a, v_cat_a_exp, v_emi_a, '2027-01', 'expense', 240000, '2027-01-02');
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'TEST 5 failed: direct EMI transaction insert bypassed RPC!';

  -- TEST 6: Direct client DELETE of EMI transaction bypassing reverse_emi_payment MUST FAIL
  v_failed := false;
  BEGIN
    DELETE FROM public.transactions WHERE id = (v_res -> 'transaction' ->> 'id')::UUID;
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'TEST 6 failed: direct EMI transaction delete bypassed reverse_emi_payment!';

  -- TEST 7: Category type change while referenced by transactions MUST FAIL
  v_failed := false;
  BEGIN
    UPDATE public.categories SET type = 'income', expense_group = NULL WHERE id = v_cat_a_exp;
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'TEST 7 failed: category type changed while referenced!';

  -- TEST 8: Internal seed helper CANNOT be called by authenticated role
  v_failed := false;
  BEGIN
    PERFORM public.seed_default_categories_internal(v_user_b);
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'TEST 8 failed: authenticated user called internal seed function!';

  -- Switch to User B and verify complete isolation
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);

  -- TEST 9: User B sees ZERO of User A rows
  SELECT COUNT(*) INTO v_count FROM public.transactions WHERE user_id = v_user_a;
  ASSERT v_count = 0, 'TEST 9a failed: User B read User A transactions!';

  SELECT COUNT(*) INTO v_count FROM public.emi_plans WHERE user_id = v_user_a;
  ASSERT v_count = 0, 'TEST 9b failed: User B read User A emi_plans!';

  SELECT COUNT(*) INTO v_count FROM public.emi_installments WHERE user_id = v_user_a;
  ASSERT v_count = 0, 'TEST 9c failed: User B read User A emi_installments!';

  -- TEST 10: User B calling reverse_emi_payment on User A's installment MUST FAIL
  v_failed := false;
  BEGIN
    PERFORM public.reverse_emi_payment(v_inst_a, NULL);
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'TEST 10 failed: User B reversed User A EMI installment!';

  RAISE NOTICE 'ALL 10 SECURITY & RLS TESTS PASSED SUCCESSFULLY.';
END
$$;

ROLLBACK;
