-- ============================================================================
-- database_security_tests.sql
-- FinTrack Strict RLS, Privilege, Catalog & Anti-Spoofing Test Suite
-- Execution: Non-destructive (BEGIN ... SET CONSTRAINTS ALL IMMEDIATE ... ROLLBACK)
-- ============================================================================

BEGIN;

-- Ensure PL/pgSQL ASSERT statements are active in this session
DO $$
BEGIN
  IF current_setting('plpgsql.check_asserts', true) IS DISTINCT FROM 'on' THEN
    PERFORM set_config('plpgsql.check_asserts', 'on', true);
  END IF;
  ASSERT current_setting('plpgsql.check_asserts') = 'on',
    'plpgsql.check_asserts must be enabled for security verification';
END
$$;

DO $$
DECLARE
  v_user_a UUID := '11111111-1111-4111-8111-111111111111';
  v_user_b UUID := '22222222-2222-4222-8222-222222222222';
  v_cat_a_exp UUID;
  v_cat_a_inc UUID;
  v_cat_b_exp UUID;
  v_tx_a UUID;
  v_emi_res JSONB;
  v_emi_a UUID;
  v_emi_tx_a UUID;
  v_inst_a UUID;
  v_affected INTEGER;
  v_count INTEGER;
  v_caught BOOLEAN;
  v_bad_fn TEXT;
  v_unprotected_tbl TEXT;
BEGIN
  -- --------------------------------------------------------------------------
  -- 0. Catalog Verification: RLS Enabled + Forced, SECURITY DEFINER search_path, anon lockdown
  -- --------------------------------------------------------------------------
  SELECT c.relname INTO v_unprotected_tbl
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname IN ('profiles', 'user_settings', 'categories', 'emi_plans', 'transactions', 'emi_installments')
    AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity)
  LIMIT 1;
  ASSERT v_unprotected_tbl IS NULL,
    format('Catalog error: table %s lacks ENABLE/FORCE ROW LEVEL SECURITY', v_unprotected_tbl);

  -- Every SECURITY DEFINER function in public must explicitly set search_path
  SELECT p.proname INTO v_bad_fn
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prosecdef = true
    AND (
      p.proconfig IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM unnest(p.proconfig) cfg WHERE cfg LIKE 'search_path=%'
      )
    )
  LIMIT 1;
  ASSERT v_bad_fn IS NULL,
    format('Catalog error: SECURITY DEFINER function %s missing fixed search_path', v_bad_fn);

  -- anon MUST have zero EXECUTE grants on custom public FinTrack functions
  ASSERT NOT EXISTS (
    SELECT 1
    FROM information_schema.routine_privileges rp
    WHERE rp.routine_schema = 'public'
      AND rp.grantee IN ('anon', 'PUBLIC')
      AND rp.routine_name IN (
        'seed_default_categories_internal', 'handle_new_user', 'initialize_user_profile',
        'restore_default_categories', 'record_emi_payment', 'create_emi_and_record_first_payment',
        'update_emi_payment', 'reverse_emi_payment', 'archive_emi_plan',
        'import_legacy_financial_data', 'clear_user_financial_data',
        'get_dashboard_summary', 'get_financial_report'
      )
  ), 'Catalog error: anon/PUBLIC holds unexpected EXECUTE grant';

  -- authenticated MUST NOT execute internal seeding or trigger functions
  ASSERT NOT EXISTS (
    SELECT 1
    FROM information_schema.routine_privileges rp
    WHERE rp.routine_schema = 'public'
      AND rp.grantee = 'authenticated'
      AND rp.routine_name IN ('seed_default_categories_internal', 'handle_new_user')
  ), 'Catalog error: authenticated holds EXECUTE on internal seeding/trigger function';

  -- anon MUST have zero table grants on FinTrack tables & view
  ASSERT NOT EXISTS (
    SELECT 1
    FROM information_schema.role_table_grants rtg
    WHERE rtg.table_schema = 'public'
      AND rtg.grantee IN ('anon', 'PUBLIC')
      AND rtg.table_name IN (
        'profiles', 'user_settings', 'categories', 'emi_plans',
        'transactions', 'emi_installments', 'v_completed_ledger'
      )
  ), 'Catalog error: anon/PUBLIC holds unexpected table privilege';

  -- --------------------------------------------------------------------------
  -- Setup two test users as superuser
  -- --------------------------------------------------------------------------
  INSERT INTO auth.users (id, email, raw_user_meta_data, aud, role)
  VALUES
    (v_user_a, 'usera@test.local', '{"display_name":"User A"}'::jsonb, 'authenticated', 'authenticated'),
    (v_user_b, 'userb@test.local', '{"display_name":"User B"}'::jsonb, 'authenticated', 'authenticated')
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO v_cat_a_exp FROM public.categories WHERE user_id = v_user_a AND slug = 'food';
  SELECT id INTO v_cat_a_inc FROM public.categories WHERE user_id = v_user_a AND slug = 'salary';
  SELECT id INTO v_cat_b_exp FROM public.categories WHERE user_id = v_user_b AND slug = 'food';
  ASSERT v_cat_a_exp IS NOT NULL AND v_cat_a_inc IS NOT NULL AND v_cat_b_exp IS NOT NULL;

  -- Switch to authenticated User A
  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);

  -- TEST 1: User A creates valid transaction under own expense category
  INSERT INTO public.transactions (user_id, category_id, type, amount_paise, transaction_date, note)
  VALUES (v_user_a, v_cat_a_exp, 'expense', 25000, '2026-12-02', 'Lunch')
  RETURNING id INTO v_tx_a;
  ASSERT v_tx_a IS NOT NULL, 'TEST 1 failed';

  -- TEST 2: Category type mismatch MUST raise foreign_key_violation (23503) or insufficient_privilege (42501)
  v_caught := false;
  BEGIN
    INSERT INTO public.transactions (user_id, category_id, type, amount_paise, transaction_date)
    VALUES (v_user_a, v_cat_a_inc, 'expense', 10000, '2026-12-02');
  EXCEPTION
    WHEN insufficient_privilege OR foreign_key_violation THEN
      v_caught := true;
  END;
  ASSERT v_caught, 'TEST 2 failed: expense transaction allowed with income category';

  -- TEST 3: Cross-user category FK attachment MUST fail cleanly (42501/23503)
  v_caught := false;
  BEGIN
    INSERT INTO public.transactions (user_id, category_id, type, amount_paise, transaction_date)
    VALUES (v_user_a, v_cat_b_exp, 'expense', 10000, '2026-12-02');
  EXCEPTION
    WHEN insufficient_privilege OR foreign_key_violation THEN
      v_caught := true;
  END;
  ASSERT v_caught, 'TEST 3 failed: User A referenced User B category';

  -- Create real EMI plan for User A using sanctioned atomic RPC
  v_emi_res := public.create_emi_and_record_first_payment(
    'AC Loan'::TEXT,
    'AC'::TEXT,
    v_cat_a_exp::UUID,
    240000::BIGINT,
    '2026-12'::TEXT,
    '2026-12-02'::DATE,
    6::INTEGER,
    1440000::BIGINT,
    0::INTEGER
  );
  v_emi_a := (v_emi_res -> 'emi_plan' ->> 'id')::UUID;
  v_emi_tx_a := (v_emi_res -> 'transaction' ->> 'id')::UUID;
  v_inst_a := (v_emi_res -> 'installment' ->> 'id')::UUID;

  -- TEST 4: Direct client INSERT on emi_installments with VALID fixtures fails ONLY due to insufficient_privilege (42501)
  v_caught := false;
  BEGIN
    INSERT INTO public.emi_installments (
      user_id, emi_plan_id, transaction_id, installment_key, installment_number, amount_paise, paid_date
    )
    VALUES (v_user_a, v_emi_a, v_tx_a, '2027-02', 2, 240000, '2027-02-02');
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_caught := true;
  END;
  ASSERT v_caught, 'TEST 4 failed: direct client insert on emi_installments did not raise 42501';

  -- TEST 5: Anti-spoofing check — authenticated role CANNOT spoof app.emi_rpc_context to insert EMI transaction
  PERFORM set_config('app.emi_rpc_context', 'true', true);
  v_caught := false;
  BEGIN
    INSERT INTO public.transactions (
      user_id, category_id, emi_plan_id, emi_installment_key, type, amount_paise, transaction_date
    )
    VALUES (v_user_a, v_cat_a_exp, v_emi_a, '2027-01', 'expense', 240000, '2027-01-02');
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_caught := true;
  END;
  PERFORM set_config('app.emi_rpc_context', 'false', true);
  ASSERT v_caught, 'TEST 5 failed: authenticated user spoofed app.emi_rpc_context to insert EMI transaction!';

  -- TEST 6: Even with spoofed app.emi_rpc_context, direct UPDATE/DELETE on EMI transaction affects 0 rows & leaves record unchanged
  PERFORM set_config('app.emi_rpc_context', 'true', true);
  UPDATE public.transactions SET amount_paise = 1 WHERE id = v_emi_tx_a;
  GET DIAGNOSTICS v_affected = ROW_COUNT;
  ASSERT v_affected = 0, 'TEST 6a failed: direct UPDATE modified EMI transaction!';

  DELETE FROM public.transactions WHERE id = v_emi_tx_a;
  GET DIAGNOSTICS v_affected = ROW_COUNT;
  ASSERT v_affected = 0, 'TEST 6b failed: direct DELETE removed EMI transaction!';
  PERFORM set_config('app.emi_rpc_context', 'false', true);

  -- TEST 7: Direct UPDATE on protected emi_plans columns (next_installment_number) MUST fail (42501)
  v_caught := false;
  BEGIN
    UPDATE public.emi_plans SET next_installment_number = 99 WHERE id = v_emi_a;
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_caught := true;
  END;
  ASSERT v_caught, 'TEST 7a failed: client updated protected next_installment_number';

  -- TEST 7b: Direct INSERT into emi_plans bypassing RPC MUST fail (42501)
  v_caught := false;
  BEGIN
    INSERT INTO public.emi_plans (user_id, category_id, name, monthly_installment_paise, start_date)
    VALUES (v_user_a, v_cat_a_exp, 'Bypass EMI', 10000, '2026-12-02');
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_caught := true;
  END;
  ASSERT v_caught, 'TEST 7b failed: client bypassed create_emi_and_record_first_payment';

  -- TEST 7c: Direct UPDATE on protected profiles migration metadata MUST fail (42501)
  v_caught := false;
  BEGIN
    UPDATE public.profiles SET last_legacy_import_key = 'spoofed' WHERE id = v_user_a;
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_caught := true;
  END;
  ASSERT v_caught, 'TEST 7c failed: client updated protected last_legacy_import_key';

  -- TEST 8: Category type change while referenced MUST fail (raise_exception P0001 / foreign_key_violation 23503)
  v_caught := false;
  BEGIN
    UPDATE public.categories SET type = 'income', expense_group = NULL WHERE id = v_cat_a_exp;
  EXCEPTION
    WHEN raise_exception OR foreign_key_violation THEN
      v_caught := true;
  END;
  ASSERT v_caught, 'TEST 8 failed: referenced category type change succeeded';

  -- TEST 9: Direct authenticated call to internal seed helper MUST fail with 42501
  v_caught := false;
  BEGIN
    PERFORM public.seed_default_categories_internal(v_user_b::UUID);
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_caught := true;
  END;
  ASSERT v_caught, 'TEST 9 failed: authenticated role executed internal seeder';

  -- --------------------------------------------------------------------------
  -- Switch to User B and verify RLS zero-row behavior & unchanged User A records
  -- --------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);

  -- SELECT returns 0 rows
  SELECT COUNT(*) INTO v_count FROM public.transactions WHERE user_id = v_user_a;
  ASSERT v_count = 0, 'TEST 10a failed: User B selected User A transactions';

  SELECT COUNT(*) INTO v_count FROM public.emi_plans WHERE user_id = v_user_a;
  ASSERT v_count = 0, 'TEST 10b failed: User B selected User A emi_plans';

  -- RLS UPDATE / DELETE by User B on User A rows MUST affect 0 rows (NOT expect exception)
  UPDATE public.transactions SET amount_paise = 999999 WHERE id = v_tx_a;
  GET DIAGNOSTICS v_affected = ROW_COUNT;
  ASSERT v_affected = 0, 'TEST 10c failed: User B updated User A transaction';

  DELETE FROM public.transactions WHERE id = v_tx_a;
  GET DIAGNOSTICS v_affected = ROW_COUNT;
  ASSERT v_affected = 0, 'TEST 10d failed: User B deleted User A transaction';

  UPDATE public.profiles SET display_name = 'Hacked' WHERE id = v_user_a;
  GET DIAGNOSTICS v_affected = ROW_COUNT;
  ASSERT v_affected = 0, 'TEST 10e failed: User B updated User A profile';

  -- RPC ownership check: User B calling reverse_emi_payment on User A installment fails with domain P0001
  v_caught := false;
  BEGIN
    PERFORM public.reverse_emi_payment(v_inst_a::UUID, NULL::UUID);
  EXCEPTION
    WHEN raise_exception THEN
      ASSERT SQLERRM ILIKE '%not found%', format('Unexpected error message: %s', SQLERRM);
      v_caught := true;
  END;
  ASSERT v_caught, 'TEST 10f failed: User B reversed User A EMI installment';

  -- Switch back to User A and verify protected records remained 100% intact
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  ASSERT (SELECT amount_paise FROM public.transactions WHERE id = v_tx_a) = 25000,
    'TEST 11a failed: User A transaction was altered!';
  ASSERT (SELECT amount_paise FROM public.transactions WHERE id = v_emi_tx_a) = 240000,
    'TEST 11b failed: User A EMI transaction was altered!';
  ASSERT (SELECT display_name FROM public.profiles WHERE id = v_user_a) = 'User A',
    'TEST 11c failed: User A profile was altered!';

  -- Enforce all deferred FK constraints right before reporting success
  SET CONSTRAINTS ALL IMMEDIATE;
  RAISE NOTICE 'ALL SECURITY, CATALOG, RLS ZERO-ROW & ANTI-SPOOFING TESTS PASSED.';
END
$$;

ROLLBACK;
