begin;
select plan(33);

select has_table('commercial', 'payment_orders', 'payment orders table exists');
select has_table('commercial', 'payment_events', 'payment events table exists');
select has_table(
  'commercial',
  'payment_audit_log',
  'payment audit table exists'
);
select ok(
  (select relforcerowsecurity
   from pg_class
   where oid = 'commercial.payment_orders'::regclass),
  'payment orders force RLS'
);
select ok(
  (select relforcerowsecurity
   from pg_class
   where oid = 'commercial.payment_events'::regclass),
  'payment events force RLS'
);
select ok(
  (select relforcerowsecurity
   from pg_class
   where oid = 'commercial.payment_audit_log'::regclass),
  'payment audit forces RLS'
);
select ok(
  has_table_privilege(
    'authenticated',
    'commercial.payment_orders',
    'SELECT'
  ),
  'authenticated users may select orders through RLS'
);
select ok(
  not has_table_privilege(
    'authenticated',
    'commercial.payment_orders',
    'INSERT'
  ),
  'authenticated users cannot create orders directly'
);
select ok(
  not has_table_privilege(
    'authenticated',
    'commercial.payment_events',
    'SELECT'
  ),
  'clients cannot inspect provider events'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'commercial.apply_mercado_pago_payment(text,text,text,text,text,text,boolean,integer,text,timestamptz,timestamptz,text)',
    'EXECUTE'
  ),
  'clients cannot apply payment events'
);
select ok(
  has_function_privilege(
    'service_role',
    'commercial.apply_mercado_pago_payment(text,text,text,text,text,text,boolean,integer,text,timestamptz,timestamptz,text)',
    'EXECUTE'
  ),
  'service role can process verified payments'
);

insert into auth.users (
  id, email, email_confirmed_at, created_at, is_anonymous
) values (
  '51000000-0000-4000-8000-000000000001',
  'checkout-user@example.invalid',
  clock_timestamp(),
  clock_timestamp(),
  false
);
insert into commercial.profiles (user_id)
values ('51000000-0000-4000-8000-000000000001');
insert into commercial.entitlements (
  user_id, state, source, valid_from, valid_until
) values (
  '51000000-0000-4000-8000-000000000001',
  'expired',
  'trial',
  clock_timestamp() - interval '8 days',
  clock_timestamp() - interval '1 day'
);

select throws_ok(
  $$
    select commercial.create_checkout_order(
      '51000000-0000-4000-8000-000000000001',
      '52000000-0000-4000-8000-000000000001',
      'resumoselect_pro_30d',
      1990,
      30::smallint,
      'test'
    )
  $$,
  'P0001',
  'payments_disabled',
  'database switch blocks checkout by default'
);

update commercial.launch_settings
set billing_enabled = true,
    free_access_enabled = false,
    updated_at = clock_timestamp()
where singleton;

select lives_ok(
  $$
    select commercial.create_checkout_order(
      '51000000-0000-4000-8000-000000000001',
      '52000000-0000-4000-8000-000000000001',
      'resumoselect_pro_30d',
      1990,
      30::smallint,
      'test'
    )
  $$,
  'service creates a checkout order after billing is enabled'
);
select is(
  (select status
   from commercial.payment_orders
   where id = '52000000-0000-4000-8000-000000000001'),
  'created',
  'new order starts in created state'
);
select is(
  (select external_reference
   from commercial.payment_orders
   where id = '52000000-0000-4000-8000-000000000001'),
  'rs_52000000000040008000000000000001',
  'external reference is opaque and deterministic'
);

select lives_ok(
  $$
    select commercial.create_checkout_order(
      '51000000-0000-4000-8000-000000000001',
      '52000000-0000-4000-8000-000000000001',
      'resumoselect_pro_30d',
      1990,
      30::smallint,
      'test'
    )
  $$,
  'same order identifier is idempotent'
);
select throws_ok(
  $$
    select commercial.create_checkout_order(
      '51000000-0000-4000-8000-000000000001',
      '52000000-0000-4000-8000-000000000001',
      'resumoselect_pro_365d',
      15990,
      365::smallint,
      'test'
    )
  $$,
  '23505',
  'idempotency_key_conflict',
  'changed amount conflicts with an existing order key'
);

select lives_ok(
  $$
    select commercial.attach_checkout_preference(
      '51000000-0000-4000-8000-000000000001',
      '52000000-0000-4000-8000-000000000001',
      'pref-test-1',
      'https://sandbox.mercadopago.com/checkout/test'
    )
  $$,
  'preference metadata is attached server-side'
);
select is(
  (select status
   from commercial.payment_orders
   where id = '52000000-0000-4000-8000-000000000001'),
  'preference_created',
  'order records preference creation'
);

select is(
  (
    commercial.apply_mercado_pago_payment(
      'notification-1',
      '700001',
      'rs_52000000000040008000000000000001',
      'payment.updated',
      'approved',
      'accredited',
      false,
      1990,
      'BRL',
      clock_timestamp(),
      clock_timestamp(),
      repeat('a', 64)
    )->>'result'
  ),
  'license_activated',
  'verified approved payment activates access'
);
select is(
  (select state::text
   from commercial.entitlements
   where user_id = '51000000-0000-4000-8000-000000000001'),
  'active',
  'entitlement becomes active'
);
select ok(
  (select valid_until > clock_timestamp() + interval '29 days'
   from commercial.entitlements
   where user_id = '51000000-0000-4000-8000-000000000001'),
  'approved payment grants the configured period'
);
select is(
  (select count(*)::integer
   from commercial.payment_events
   where event_key = 'notification-1'),
  1,
  'first notification is audited once'
);

select is(
  (
    commercial.apply_mercado_pago_payment(
      'notification-1',
      '700001',
      'rs_52000000000040008000000000000001',
      'payment.updated',
      'approved',
      'accredited',
      false,
      1990,
      'BRL',
      clock_timestamp(),
      clock_timestamp(),
      repeat('a', 64)
    )->>'duplicate'
  ),
  'true',
  'duplicate webhook is acknowledged idempotently'
);
select is(
  (select count(*)::integer
   from commercial.payment_events
   where event_key = 'notification-1'),
  1,
  'duplicate webhook does not duplicate its event'
);

select is(
  (
    commercial.apply_mercado_pago_payment(
      'notification-amount-tampered',
      '700001',
      'rs_52000000000040008000000000000001',
      'payment.updated',
      'approved',
      'accredited',
      false,
      1,
      'BRL',
      clock_timestamp(),
      clock_timestamp(),
      repeat('b', 64)
    )->>'result'
  ),
  'amount_or_currency_mismatch',
  'amount mismatch cannot grant or extend access'
);
select is(
  (
    commercial.apply_mercado_pago_payment(
      'notification-live-mode-tampered',
      '700001',
      'rs_52000000000040008000000000000001',
      'payment.updated',
      'approved',
      'accredited',
      true,
      1990,
      'BRL',
      clock_timestamp(),
      clock_timestamp(),
      repeat('c', 64)
    )->>'result'
  ),
  'environment_mismatch',
  'live mode mismatch cannot grant or extend access'
);

select is(
  (
    commercial.apply_mercado_pago_payment(
      'notification-refund',
      '700001',
      'rs_52000000000040008000000000000001',
      'payment.updated',
      'refunded',
      'refunded',
      false,
      1990,
      'BRL',
      clock_timestamp(),
      clock_timestamp(),
      repeat('d', 64)
    )->>'result'
  ),
  'license_recomputed_after_reversal',
  'refund recomputes paid access'
);
select is(
  (select state::text
   from commercial.entitlements
   where user_id = '51000000-0000-4000-8000-000000000001'),
  'expired',
  'refund expires access when no approved period remains'
);
select is(
  (select status
   from commercial.payment_orders
   where id = '52000000-0000-4000-8000-000000000001'),
  'refunded',
  'order records reversal status'
);
select ok(
  (select count(*) >= 3
   from commercial.payment_audit_log
   where order_id = '52000000-0000-4000-8000-000000000001'),
  'commercial lifecycle leaves an audit trail'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"51000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);
select is(
  (select count(*)::integer from commercial.payment_orders),
  1,
  'RLS exposes only the current user order'
);
select throws_ok(
  $$
    insert into commercial.payment_orders (
      id, user_id, external_reference, expected_amount_cents,
      currency, access_days, environment
    ) values (
      gen_random_uuid(),
      '51000000-0000-4000-8000-000000000001',
      'rs_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      1990,
      'BRL',
      30,
      'test'
    )
  $$,
  '42501',
  null,
  'authenticated client cannot insert an order'
);
reset role;

select * from finish();
rollback;
