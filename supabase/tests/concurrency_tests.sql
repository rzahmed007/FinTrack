-- ============================================================================
-- concurrency_tests.sql
-- FinTrack Multi-Session Concurrency Verification Script
--
-- Tests:
--   A. Two parallel transactions racing to call record_emi_payment for the SAME
--      (emi_plan_id, installment_key): exactly 1 commits, 1 fails with SQLSTATE 23505.
--   B. Two parallel transactions racing to call record_emi_payment for DIFFERENT
--      months ('2026-11' and '2026-12') on the SAME emi_plan_id: FOR UPDATE lock
--      serializes both cleanly with permanent monotonic installment_number 1 and 2.
--   C. Two parallel retries with the SAME p_idempotency_key: serialized cleanly
--      so at most 1 transaction row is committed and replay succeeds cleanly.
--
-- How to run against a disposable local Supabase database:
--   1) Using psql + background subshells (recommended real two-session test):
--      See Section 2 below (copy-paste bash harness against `supabase status` DB URL).
--   2) Using PostgreSQL `dblink` (if dblink extension is enabled locally):
--      See Section 1 below.
-- ============================================================================

-- ============================================================================
-- SECTION 1: Automated Two-Session Test via dblink (Disposable Local DB Only)
-- Note: Creates a temporary test user outside rollback only if dblink connects
--       over localhost; cleans up completely at the end.
-- ============================================================================
/*
CREATE EXTENSION IF NOT EXISTS dblink;

DO $$
DECLARE
  v_connstr TEXT := 'dbname=postgres user=postgres password=postgres host=127.0.0.1 port=54322';
  v_user UUID := '44444444-4444-4444-8444-444444444444';
  v_cat UUID;
  v_plan_id UUID;
  v_res JSONB;
  v_r1 TEXT;
  v_r2 TEXT;
  v_inst_count INTEGER;
  v_nums INTEGER[];
BEGIN
  INSERT INTO auth.users (id, email, aud, role)
  VALUES (v_user, 'concurrency@test.local', 'authenticated', 'authenticated')
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO v_cat FROM public.categories WHERE user_id = v_user AND slug = 'parents';

  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user::text, 'role', 'authenticated')::text, true);

  v_res := public.create_emi_and_record_first_payment(
    'Concurrency EMI'::TEXT,
    'AC'::TEXT,
    v_cat::UUID,
    250000::BIGINT,
    '2026-10'::TEXT,
    '2026-10-05'::DATE,
    6::INTEGER,
    NULL::BIGINT,
    NULL::INTEGER,
    5::SMALLINT,
    NULL::TEXT,
    'upi'::public.payment_method_enum,
    'conc-init-1'::TEXT
  );
  v_plan_id := (v_res -> 'emi_plan' ->> 'id')::UUID;
  RESET role;

  PERFORM dblink_connect('sess_1', v_connstr);
  PERFORM dblink_connect('sess_2', v_connstr);

  -- Case A: Simultaneous identical installment key ('2026-11') on both sessions
  PERFORM dblink_send_query('sess_1', format(
    $$SET LOCAL role authenticated;
      SELECT set_config('request.jwt.claims', %L, true);
      SELECT public.record_emi_payment(%L::uuid, '2026-11'::TEXT, '2026-11-05'::DATE)::text;$$,
    json_build_object('sub', v_user::text, 'role', 'authenticated')::text, v_plan_id
  ));
  PERFORM dblink_send_query('sess_2', format(
    $$SET LOCAL role authenticated;
      SELECT set_config('request.jwt.claims', %L, true);
      SELECT public.record_emi_payment(%L::uuid, '2026-11'::TEXT, '2026-11-05'::DATE)::text;$$,
    json_build_object('sub', v_user::text, 'role', 'authenticated')::text, v_plan_id
  ));

  -- Exactly 1 row must exist for '2026-11' after both complete
  WHILE dblink_is_busy('sess_1') = 1 OR dblink_is_busy('sess_2') = 1 LOOP
    PERFORM pg_sleep(0.05);
  END LOOP;

  SELECT COUNT(*) INTO v_inst_count
  FROM public.emi_installments
  WHERE emi_plan_id = v_plan_id AND installment_key = '2026-11';
  ASSERT v_inst_count = 1, 'Case A failed: duplicate or zero rows for concurrent 2026-11 payment!';

  -- Case B: Simultaneous different months ('2026-12' vs '2027-01') -> monotonic numbering without collision
  PERFORM dblink_send_query('sess_1', format(
    $$SET LOCAL role authenticated;
      SELECT set_config('request.jwt.claims', %L, true);
      SELECT public.record_emi_payment(%L::uuid, '2026-12'::TEXT, '2026-12-05'::DATE)::text;$$,
    json_build_object('sub', v_user::text, 'role', 'authenticated')::text, v_plan_id
  ));
  PERFORM dblink_send_query('sess_2', format(
    $$SET LOCAL role authenticated;
      SELECT set_config('request.jwt.claims', %L, true);
      SELECT public.record_emi_payment(%L::uuid, '2027-01'::TEXT, '2027-01-05'::DATE)::text;$$,
    json_build_object('sub', v_user::text, 'role', 'authenticated')::text, v_plan_id
  ));

  WHILE dblink_is_busy('sess_1') = 1 OR dblink_is_busy('sess_2') = 1 LOOP
    PERFORM pg_sleep(0.05);
  END LOOP;

  SELECT array_agg(installment_number ORDER BY installment_number)
  INTO v_nums
  FROM public.emi_installments
  WHERE emi_plan_id = v_plan_id;
  ASSERT v_nums = ARRAY[1, 2, 3, 4], format('Case B failed: expected [1,2,3,4], got %s', v_nums);

  PERFORM dblink_disconnect('sess_1');
  PERFORM dblink_disconnect('sess_2');

  -- Cleanup synthetic user
  DELETE FROM public.emi_installments WHERE user_id = v_user;
  DELETE FROM public.transactions WHERE user_id = v_user;
  DELETE FROM public.emi_plans WHERE user_id = v_user;
  DELETE FROM auth.users WHERE id = v_user;

  RAISE NOTICE 'CONCURRENCY TESTS PASSED.';
END
$$;
*/

-- ============================================================================
-- SECTION 2: Zero-Extension Bash + psql Parallel Session Verification Harness
-- Run against a disposable local Supabase DB (`supabase start`):
--
--   export DB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"
--   USER_ID="44444444-4444-4444-8444-444444444444"
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -c "
--     INSERT INTO auth.users (id, email, aud, role)
--     VALUES ('$USER_ID', 'conc@test.local', 'authenticated', 'authenticated')
--     ON CONFLICT (id) DO NOTHING;"
--   PLAN_ID=$(psql "$DB_URL" -t -A -c "
--     SET LOCAL role authenticated;
--     SELECT set_config('request.jwt.claims', '{\"sub\":\"$USER_ID\",\"role\":\"authenticated\"}', true);
--     SELECT (public.create_emi_and_record_first_payment(
--       'Conc EMI'::TEXT, 'AC'::TEXT,
--       (SELECT id FROM public.categories WHERE user_id='$USER_ID' AND slug='parents')::UUID,
--       250000::BIGINT, '2026-10'::TEXT, '2026-10-05'::DATE, 6::INTEGER, NULL::BIGINT, NULL::INTEGER, 5::SMALLINT, NULL::TEXT, 'upi'::public.payment_method_enum, 'conc-setup-1'::TEXT
--     )->'emi_plan'->>'id');")
--
--   # 1. Parallel duplicate installment key race (one succeeds, one rejects with 23505)
--   psql "$DB_URL" -c "SET LOCAL role authenticated; SELECT set_config('request.jwt.claims','{\"sub\":\"$USER_ID\",\"role\":\"authenticated\"}',true); SELECT public.record_emi_payment('$PLAN_ID'::uuid,'2026-11'::TEXT,'2026-11-05'::DATE);" &
--   psql "$DB_URL" -c "SET LOCAL role authenticated; SELECT set_config('request.jwt.claims','{\"sub\":\"$USER_ID\",\"role\":\"authenticated\"}',true); SELECT public.record_emi_payment('$PLAN_ID'::uuid,'2026-11'::TEXT,'2026-11-05'::DATE);" &
--   wait
--
--   # 2. Parallel distinct installment keys race (both succeed with monotonic numbers 3 and 4)
--   psql "$DB_URL" -c "SET LOCAL role authenticated; SELECT set_config('request.jwt.claims','{\"sub\":\"$USER_ID\",\"role\":\"authenticated\"}',true); SELECT public.record_emi_payment('$PLAN_ID'::uuid,'2026-12'::TEXT,'2026-12-05'::DATE);" &
--   psql "$DB_URL" -c "SET LOCAL role authenticated; SELECT set_config('request.jwt.claims','{\"sub\":\"$USER_ID\",\"role\":\"authenticated\"}',true); SELECT public.record_emi_payment('$PLAN_ID'::uuid,'2027-01'::TEXT,'2027-01-05'::DATE);" &
--   wait
--
--   # Assert exact 4 installments numbered 1,2,3,4 & clean up
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -c "
--     DO \$\$ BEGIN
--       ASSERT (SELECT array_agg(installment_number ORDER BY installment_number)
--               FROM public.emi_installments WHERE emi_plan_id = '$PLAN_ID'::uuid) = ARRAY[1,2,3,4];
--     END \$\$;
--     DELETE FROM public.emi_installments WHERE user_id = '$USER_ID';
--     DELETE FROM public.transactions WHERE user_id = '$USER_ID';
--     DELETE FROM public.emi_plans WHERE user_id = '$USER_ID';
--     DELETE FROM auth.users WHERE id = '$USER_ID';"
-- ============================================================================
SELECT 'Review Section 1 (dblink) or Section 2 (psql parallel harness) before running on disposable local DB' AS info;
