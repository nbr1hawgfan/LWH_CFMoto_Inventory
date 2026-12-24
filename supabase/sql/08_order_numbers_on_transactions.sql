-- 3.10.0 (2026-12-24)
-- 1) cust_order_numbers: permanent copy of ArcBest's order numbers (the 400-series Order #). A Replace upload deletes
--    lines from cust_open_orders, and past shipments must keep their order number after that.
-- 2) cust_app_transactions: order_no on every outbound unit and load (blank when ArcBest never sent one).
-- 3) cust3_orders: booked_unlisted = upcoming outbound pickups per day whose 801 ref is not on the open-orders list.

create table if not exists public.cust_order_numbers (
  customer text not null, ref text not null, item_number text not null, order_no text not null,
  dealer text not null default '', first_seen timestamptz not null default now(),
  primary key (customer, ref, item_number, order_no)
);
alter table public.cust_order_numbers enable row level security;
revoke all on public.cust_order_numbers from anon, authenticated;

create or replace function public.cust_order_numbers_keep() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if trim(coalesce(new.order_no, '')) <> '' then
    insert into cust_order_numbers (customer, ref, item_number, order_no, dealer)
    select distinct new.customer, k.ref, upper(trim(new.item_number)), trim(new.order_no), coalesce(new.dealer, '')
      from (values (cust3_ref_norm(new.arcbest_ref)), (cust3_ref_norm(new.load_id))) k(ref)
     where k.ref is not null
    on conflict (customer, ref, item_number, order_no) do update set dealer = excluded.dealer
      where cust_order_numbers.dealer is distinct from excluded.dealer;
  end if;
  return null;
end $$;
revoke all on function public.cust_order_numbers_keep() from public, anon, authenticated;

drop trigger if exists cust_order_numbers_keep on public.cust_open_orders;
create trigger cust_order_numbers_keep after insert or update on public.cust_open_orders
  for each row execute function public.cust_order_numbers_keep();

insert into public.cust_order_numbers (customer, ref, item_number, order_no, dealer)
select o.customer, k.ref, upper(trim(o.item_number)), trim(o.order_no), max(coalesce(o.dealer, ''))
  from public.cust_open_orders o
  cross join lateral (values (cust3_ref_norm(o.arcbest_ref)), (cust3_ref_norm(o.load_id))) k(ref)
 where k.ref is not null and trim(coalesce(o.order_no, '')) <> ''
 group by 1, 2, 3, 4
on conflict do nothing;

-- The two functions are patched in place, so the rest of each stays exactly as it is live. Stops if the text is not as expected.
do $mig$
declare d text; n text;
  procedure_note text := 'cust_app_transactions / cust3_orders is not as expected, nothing changed';
begin
  d := replace(pg_get_functiondef('public.cust_app_transactions(text,date,date,text)'::regprocedure), chr(13), '');
  if position('ono as' in d) = 0 then
    n := replace(d, $a$    lines as (     -- per-load item lines$a$, $b$    onx as materialized (  -- ArcBest order numbers per load + item. Split loads keep the order for the dealer on the bill when names match;
                           -- an item that is not on the order takes the order number only when that ref has just one.
        select distinct x.inv_receipt, x.bill_to_ref, x.item_number, x.order_no
          from (select t.*, k.order_no, k.item_number = upper(t.item_number) item_hit,
                       bool_or(k.item_number = upper(t.item_number)) over w any_item,
                       min(k.order_no) over w = max(k.order_no) over w one_order,
                       regexp_replace(upper(k.dealer), '[^A-Z0-9]', '', 'g') = t.dealer hit,
                       bool_or(k.item_number = upper(t.item_number) and regexp_replace(upper(k.dealer), '[^A-Z0-9]', '', 'g') = t.dealer) over w any_hit
                  from (select distinct tx.inv_receipt, tx.bill_to_ref, tx.item_number,
                               regexp_replace(upper(coalesce(ld.consignee, '')), '[^A-Z0-9]', '', 'g') dealer
                          from tx left join ld on ld.pro_number = tx.inv_receipt::text
                         where tx.transaction_type = 'Outbound' and tx.bill_to_ref <> '') t
                  join public.cust_order_numbers k on k.customer = (select code from cu) and k.ref = public.cust3_ref_norm(t.bill_to_ref)
                window w as (partition by t.inv_receipt, t.bill_to_ref, t.item_number)) x
         where case when x.any_item then x.item_hit and (x.hit or not x.any_hit) else x.one_order end
    ),
    ono as (select inv_receipt, bill_to_ref, item_number, string_agg(distinct order_no, ', ' order by order_no) order_no from onx group by 1, 2, 3),
    onl as (select inv_receipt::text pro, string_agg(distinct order_no, ', ' order by order_no) order_no from onx group by 1),
    lines as (     -- per-load item lines$b$);
    if n = d then raise exception '%', procedure_note; end if; d := n;
    n := replace(d, $a$'inv_receipt', pro_number, 'bill_to_ref', coalesce(bill_to_ref, ''),$a$, $b$'inv_receipt', pro_number, 'bill_to_ref', coalesce(bill_to_ref, ''), 'order_no', coalesce(onl.order_no, ''),$b$);
    if n = d then raise exception '%', procedure_note; end if; d := n;
    n := replace(d, $a$order by load_date desc, direction, pro_number) from ldl)$a$, $b$order by load_date desc, direction, pro_number) from ldl left join onl on onl.pro = ldl.pro_number)$b$);
    if n = d then raise exception '%', procedure_note; end if; d := n;
    n := replace(d, $a$'inv_receipt', inv_receipt::text, 'bill_to_ref', bill_to_ref, 'unique2', unique2)$a$, $b$'inv_receipt', txl.inv_receipt::text, 'bill_to_ref', txl.bill_to_ref, 'order_no', coalesce(ono.order_no, ''), 'unique2', unique2)$b$);
    if n = d then raise exception '%', procedure_note; end if; d := n;
    n := replace(d, $a$'item_number', item_number, 'item_description', item_description,
                    'qty', quantity$a$, $b$'item_number', txl.item_number, 'item_description', item_description,
                    'qty', quantity$b$);
    if n = d then raise exception '%', procedure_note; end if; d := n;
    n := replace(d, $a$order by transaction_date desc, transaction_type, inv_receipt, lwh_id) from txl)$a$, $b$order by transaction_date desc, transaction_type, txl.inv_receipt, lwh_id)
                 from txl left join ono on txl.transaction_type = 'Outbound' and ono.inv_receipt = txl.inv_receipt
                                       and ono.bill_to_ref = txl.bill_to_ref and ono.item_number = txl.item_number)$b$);
    if n = d then raise exception '%', procedure_note; end if;
    execute n;
  end if;

  d := pg_get_functiondef('public.cust3_orders(text)'::regprocedure);
  if position('booked_unlisted' in d) = 0 then
    n := replace(d, $a$  'lines', coalesce((select jsonb_agg($a$, $b$  'booked_unlisted', coalesce((select jsonb_agg(z order by z.day) from (
      select (a.start_at at time zone 'America/Chicago')::date as day, count(*) as loads from appt_appointments a
       where a.direction ilike 'out%' and coalesce(a.status, '') not in ('CANCELLED', 'CANCELED', 'NO_SHOW', 'DONE')
         and (a.start_at at time zone 'America/Chicago')::date >= (now() at time zone 'America/Chicago')::date
         and coalesce(regexp_replace(upper(trim(a.ref_no)), '[^0-9A-Z]', '', 'g'), '') not in (select r from refs where r is not null)
       group by 1) z), '[]'::jsonb),
  'lines', coalesce((select jsonb_agg($b$);
    if n = d then raise exception '%', procedure_note; end if;
    execute n;
  end if;
end $mig$;
