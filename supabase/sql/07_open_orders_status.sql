/* 07 - Open orders: ArcBest's own order status (Pending / On Hold for Inventory / Shipped), from the Status column of the 801 Numbers layout.
   Kept as cust_open_orders.order_status and shown next to our WMS status; it never changes what counts as Allocated.
   A file with no Status column (the other ArcBest group's layout, or the TLand tool) leaves the last known status alone.
   cust3_orders returns order_status per line and pending / on_hold open units per item.
   Applied 2026-12-22 (Supabase migration cust_open_orders_status). Edits the live functions in place and stops if they aren't what it expects. */
alter table public.cust_open_orders add column if not exists order_status text not null default '';

do $mig$
declare d text; r text[];
begin
  d := replace(pg_get_functiondef('public.cust3_orders_upload(text,text,text,text,jsonb)'::regprocedure), chr(13), '');
  foreach r slice 1 in array array[
    ['''delivery_no'', ''''))), 40)) delivery_no', '''delivery_no'', ''''))), 40)) delivery_no, max(left(trim(coalesce(r->>''order_status'', '''')), 40)) order_status'],
    ['(o.qty, o.load_id, o.dealer, o.delivery_no) is distinct from (i.qty, i.load_id, i.dealer, i.delivery_no)',
     '(o.qty, o.load_id, o.dealer, o.delivery_no, o.order_status) is distinct from (i.qty, i.load_id, i.dealer, i.delivery_no, coalesce(nullif(i.order_status, ''''), o.order_status))'],
    ['ship_zip, delivery_no, upload_id)', 'ship_zip, delivery_no, order_status, upload_id)'],
    ['ship_zip, delivery_no, v_id from _in', 'ship_zip, delivery_no, order_status, v_id from _in'],
    ['delivery_no = excluded.delivery_no,', 'delivery_no = excluded.delivery_no, order_status = coalesce(nullif(excluded.order_status, ''''), o.order_status),']]
  loop
    if (length(d) - length(replace(d, r[1], ''))) / length(r[1]) <> 1 then raise exception 'upload: expected once: %', r[1]; end if;
    d := replace(d, r[1], r[2]);
  end loop;
  execute d;

  d := replace(pg_get_functiondef('public.cust3_orders(text)'::regprocedure), chr(13), '');
  foreach r slice 1 in array array[
    ['sum(open_qty) allocated,', 'sum(open_qty) allocated, sum(open_qty) filter (where order_status ilike ''%pend%'') pending, sum(open_qty) filter (where order_status ilike ''%hold%'') on_hold,'],
    ['coalesce(a.allocated, 0) allocated,', 'coalesce(a.allocated, 0) allocated, coalesce(a.pending, 0) pending, coalesce(a.on_hold, 0) on_hold,'],
    ['''allocated'', allocated,', '''allocated'', allocated, ''pending'', pending, ''on_hold'', on_hold,'],
    ['''ship_zip'', ship_zip, ''delivery_no'', delivery_no,', '''ship_zip'', ship_zip, ''delivery_no'', delivery_no, ''order_status'', order_status,']]
  loop
    if (length(d) - length(replace(d, r[1], ''))) / length(r[1]) <> 1 then raise exception 'orders: expected once: %', r[1]; end if;
    d := replace(d, r[1], r[2]);
  end loop;
  execute d;
end $mig$;
