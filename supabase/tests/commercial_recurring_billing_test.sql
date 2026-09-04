begin;
select plan(51);

select has_column(
  'commercial', 'launch_settings', 'mercado_pago_monthly_plan_id',
  'launch settings cache the recurring Mercado Pago plan'
);

select has_column(
  'commercial', 'payment_orders', 'billing_mode',
  'payment orders store the billing mode'
);
select has_column(
  'commercial', 'payment_orders', 'provider_subscription_id',
  'payment orders store the recurring subscription id'
);
select has_column(
  'commercial', 'payment_orders', 'provider_subscription_status',
  'payment orders store the provider subscription lifecycle'
);
select has_column(
  'commercial', 'payment_orders', 'next_payment_at',
  'payment orders store the next provider billing date'
);
select has_column(
  'commercial', 'payment_orders', 'subscription_cancelled_at',
  'payment orders store when renewal was cancelled'
);
select has_table(
  'commercial', 'payment_periods',
  'each provider payment has an auditable access period'
);
select ok(
  (select relforcerowsecurity
   from pg_class
   where oid = 'commercial.payment_periods'::regclass),
  'payment periods force RLS'
);
select ok(
  not has_table_privilege(
    'authenticated', 'commercial.payment_periods', 'SELECT'
  ),
  'clients cannot inspect payment periods directly'
);
select ok(
  not has_table_privilege(
    'authenticated', 'commercial.payment_orders', 'INSERT'
  ),
  'clients cannot create recurring orders directly'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'commercial.attach_authorized_subscription(uuid,uuid,text)',
    'EXECUTE'
  ),
  'clients cannot attach authorized subscriptions directly'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'commercial.current_subscription(uuid)',
    'EXECUTE'
  ),
  'clients cannot bypass the subscription status backend'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'commercial.sync_subscription_lifecycle(uuid,uuid,text,timestamp with time zone,timestamp with time zone)',
    'EXECUTE'
  ),
  'clients cannot change subscription lifecycle directly'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'commercial.cancellable_subscription_candidates(uuid)',
    'EXECUTE'
  ),
  'clients cannot list cancellable subscriptions directly'
);

insert into auth.users (
  id, email, email_confirmed_at, created_at, is_anonymous
) values (
  '53000000-0000-4000-8000-000000000001',
  'recurring-user@example.invalid',
  clock_timestamp(),
  clock_timestamp(),
  false
);
insert into commercial.entitlements (
  user_id, state, source, valid_from, valid_until
) values (
  '53000000-0000-4000-8000-000000000001',
  'expired',
  'trial',
  clock_timestamp() - interval '8 days',
  clock_timestamp() - interval '1 day'
);

update commercial.launch_settings
set billing_enabled = true,
    free_access_enabled = false,
    updated_at = clock_timestamp()
where singleton;

select lives_ok(
  $$
    select commercial.create_checkout_order(
      '53000000-0000-4000-8000-000000000001',
      '54000000-0000-4000-8000-000000000001',
      'resumoselect_pro_30d',
      1990,
      30::smallint,
      'test'
    )
  $$,
  'monthly order is created through the server catalog'
);
select is(
  (select billing_mode
   from commercial.payment_orders
   where id = '54000000-0000-4000-8000-000000000001'),
  'recurring',
  'monthly order is marked recurring'
);

select lives_ok(
  $$
    select commercial.attach_authorized_subscription(
      '53000000-0000-4000-8000-000000000001',
      '54000000-0000-4000-8000-000000000001',
      'preapproval-test-1'
    )
  $$,
  'authorized monthly subscription is attached server-side'
);
select lives_ok(
  $$
    select commercial.attach_authorized_subscription(
      '53000000-0000-4000-8000-000000000001',
      '54000000-0000-4000-8000-000000000001',
      'preapproval-test-1'
    )
  $$,
  'attaching the same authorized subscription is idempotent'
);
select is(
  (select provider_subscription_id
   from commercial.payment_orders
   where id = '54000000-0000-4000-8000-000000000001'),
  'preapproval-test-1',
  'provider subscription id is persisted'
);
select ok(
  (select checkout_url is null
   from commercial.payment_orders
   where id = '54000000-0000-4000-8000-000000000001'),
  'authorized subscription does not persist a hosted checkout URL'
);
select is(
  (select status
   from commercial.payment_orders
   where id = '54000000-0000-4000-8000-000000000001'),
  'pending',
  'recurring checkout waits for the first provider payment'
);

select is(
  (
    commercial.apply_mercado_pago_payment(
      'recurring-notification-1',
      '800001',
      'rs_54000000000040008000000000000001',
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
  'first recurring invoice activates access'
);
select is(
  (select count(*)::integer
   from commercial.payment_periods
   where order_id = '54000000-0000-4000-8000-000000000001'),
  1,
  'first recurring invoice creates one access period'
);

select is(
  (commercial.current_subscription(
    '53000000-0000-4000-8000-000000000001'
  )->>'order_id'),
  '54000000-0000-4000-8000-000000000001',
  'the approved recurring order is the canonical subscription'
);
select is(
  (commercial.current_subscription(
    '53000000-0000-4000-8000-000000000001'
  )->>'lifecycle'),
  'active',
  'the canonical paid subscription is active'
);
select throws_ok(
  $$
    select commercial.create_checkout_order(
      '53000000-0000-4000-8000-000000000001',
      '54000000-0000-4000-8000-000000000099',
      'resumoselect_pro_30d',
      1990,
      30::smallint,
      'test'
    )
  $$,
  'P0001',
  'active_subscription_exists',
  'an active paid account cannot create a duplicate monthly subscription'
);
select lives_ok(
  $$
    select commercial.sync_subscription_lifecycle(
      '53000000-0000-4000-8000-000000000001',
      '54000000-0000-4000-8000-000000000001',
      'cancelled',
      null,
      clock_timestamp()
    )
  $$,
  'renewal cancellation is recorded without cancelling paid access'
);
select is(
  (commercial.current_subscription(
    '53000000-0000-4000-8000-000000000001'
  )->>'lifecycle'),
  'cancellation_scheduled',
  'cancelled renewal remains scheduled through the paid period'
);
select lives_ok(
  $$
    select commercial.sync_subscription_lifecycle(
      '53000000-0000-4000-8000-000000000001',
      '54000000-0000-4000-8000-000000000001',
      'cancelled',
      null,
      clock_timestamp()
    )
  $$,
  'repeating the same cancellation state is idempotent'
);
select is(
  (select state::text
   from commercial.entitlements
   where user_id = '53000000-0000-4000-8000-000000000001'),
  'active',
  'cancelling renewal does not revoke the paid entitlement'
);
select ok(
  (select valid_until > clock_timestamp() + interval '29 days'
   from commercial.entitlements
   where user_id = '53000000-0000-4000-8000-000000000001'),
  'cancelling renewal preserves the already-paid access date'
);
select lives_ok(
  $$
    select commercial.sync_subscription_lifecycle(
      '53000000-0000-4000-8000-000000000001',
      '54000000-0000-4000-8000-000000000001',
      'authorized',
      clock_timestamp() + interval '30 days',
      null
    )
  $$,
  'reactivating renewal clears the cancellation marker'
);
select is(
  (commercial.current_subscription(
    '53000000-0000-4000-8000-000000000001'
  )->>'lifecycle'),
  'active',
  'reactivating renewal returns the subscription to active'
);
select is(
  (select subscription_cancelled_at
   from commercial.payment_orders
   where id = '54000000-0000-4000-8000-000000000001'),
  null,
  'reactivating renewal clears the cancellation timestamp'
);

select is(
  (
    commercial.apply_mercado_pago_payment(
      'recurring-notification-2',
      '800002',
      'rs_54000000000040008000000000000001',
      'payment.updated',
      'approved',
      'accredited',
      false,
      1990,
      'BRL',
      clock_timestamp(),
      clock_timestamp(),
      repeat('b', 64)
    )->>'result'
  ),
  'license_activated',
  'second recurring invoice extends access'
);
select is(
  (select count(*)::integer
   from commercial.payment_periods
   where order_id = '54000000-0000-4000-8000-000000000001'
     and payment_status = 'approved'),
  2,
  'two approved recurring invoices remain independently auditable'
);
select ok(
  (select valid_until > clock_timestamp() + interval '58 days'
   from commercial.entitlements
   where user_id = '53000000-0000-4000-8000-000000000001'),
  'second recurring invoice extends the entitlement by another period'
);

select is(
  (
    commercial.apply_mercado_pago_payment(
      'recurring-notification-2',
      '800002',
      'rs_54000000000040008000000000000001',
      'payment.updated',
      'approved',
      'accredited',
      false,
      1990,
      'BRL',
      clock_timestamp(),
      clock_timestamp(),
      repeat('b', 64)
    )->>'duplicate'
  ),
  'true',
  'duplicate recurring notifications do not grant twice'
);

select is(
  (
    commercial.apply_mercado_pago_payment(
      'recurring-refund-2',
      '800002',
      'rs_54000000000040008000000000000001',
      'payment.updated',
      'refunded',
      'refunded',
      false,
      1990,
      'BRL',
      clock_timestamp(),
      clock_timestamp(),
      repeat('c', 64)
    )->>'result'
  ),
  'license_recomputed_after_reversal',
  'refunding the latest invoice recomputes the remaining period'
);
select is(
  (select state::text
   from commercial.entitlements
   where user_id = '53000000-0000-4000-8000-000000000001'),
  'active',
  'an earlier approved monthly period remains active after a later refund'
);
select is(
  (select payment_status
   from commercial.payment_periods
   where provider_payment_id = '800002'),
  'refunded',
  'the refunded monthly invoice is marked independently'
);

insert into auth.users (
  id, email, email_confirmed_at, created_at, is_anonymous
) values (
  '55000000-0000-4000-8000-000000000001',
  'multi-order-reversal@example.invalid',
  clock_timestamp(),
  clock_timestamp(),
  false
);
insert into commercial.entitlements (
  user_id, state, source, valid_from, valid_until
) values (
  '55000000-0000-4000-8000-000000000001',
  'expired',
  'trial',
  clock_timestamp() - interval '8 days',
  clock_timestamp() - interval '1 day'
);
select lives_ok(
  $$
    select commercial.create_checkout_order(
      '55000000-0000-4000-8000-000000000001',
      '56000000-0000-4000-8000-000000000001',
      'resumoselect_pro_365d',
      15990,
      365::smallint,
      'test'
    )
  $$,
  'first annual order is created for a multi-order account'
);
select lives_ok(
  $$
    select commercial.create_checkout_order(
      '55000000-0000-4000-8000-000000000001',
      '56000000-0000-4000-8000-000000000002',
      'resumoselect_pro_365d',
      15990,
      365::smallint,
      'test'
    )
  $$,
  'second annual order is created for the same account'
);
select is(
  (commercial.apply_mercado_pago_payment(
    'multi-order-approval-1',
    '900001',
    'rs_56000000000040008000000000000001',
    'payment.updated',
    'approved',
    'accredited',
    false,
    15990,
    'BRL',
    clock_timestamp(),
    clock_timestamp(),
    repeat('e', 64)
  )->>'result'),
  'license_activated',
  'first annual order activates the multi-order account'
);
select is(
  (commercial.apply_mercado_pago_payment(
    'multi-order-approval-2',
    '900002',
    'rs_56000000000040008000000000000002',
    'payment.updated',
    'approved',
    'accredited',
    false,
    15990,
    'BRL',
    clock_timestamp(),
    clock_timestamp(),
    repeat('f', 64)
  )->>'result'),
  'license_activated',
  'second annual order extends the multi-order account'
);
select is(
  (commercial.apply_mercado_pago_payment(
    'multi-order-refund-2',
    '900002',
    'rs_56000000000040008000000000000002',
    'payment.updated',
    'refunded',
    'refunded',
    false,
    15990,
    'BRL',
    clock_timestamp(),
    clock_timestamp(),
    repeat('0', 64)
  )->>'result'),
  'license_recomputed_after_reversal',
  'refunding the latest annual order recomputes access'
);
select is(
  (select state::text
   from commercial.entitlements
   where user_id = '55000000-0000-4000-8000-000000000001'),
  'active',
  'an earlier annual order remains active after a later annual refund'
);
select ok(
  (select valid_until > clock_timestamp() + interval '364 days'
   from commercial.entitlements
   where user_id = '55000000-0000-4000-8000-000000000001'),
  'the earlier annual period remains the entitlement end date'
);
select is(
  (select payment_status
   from commercial.payment_periods
   where provider_payment_id = '900002'),
  'refunded',
  'the refunded annual payment is marked independently'
);

select is(
  (
    commercial.apply_mercado_pago_payment(
      'recurring-refund-1',
      '800001',
      'rs_54000000000040008000000000000001',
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
  'refunding all monthly invoices removes paid access'
);
select is(
  (select state::text
   from commercial.entitlements
   where user_id = '53000000-0000-4000-8000-000000000001'),
  'expired',
  'no approved recurring period leaves the entitlement expired'
);

select * from finish();
rollback;
