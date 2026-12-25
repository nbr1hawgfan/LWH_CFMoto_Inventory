/* Signed BOLs (3.12.0): scans from S:\billing\~~Warehouse Scan Folders matched to loads by Bill-To Ref.
   Files live in the private bucket cust-bols. Everything goes through the customer-bols edge function (app) or
   Sync-SignedBols.ps1 on APP02 (service key). Nothing here touches dock photos or customer-app-v3. */

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cust-bols', 'cust-bols', false, 26214400, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do nothing;

create table if not exists public.cust_bol_settings (
  customer     text primary key,
  enabled      boolean not null default false,     -- true = every signed-in user of the app sees Signed BOLs
  preview      text[] not null default '{}',       -- user names that see it while enabled is false
  hide_review  text[] not null default '{}',       -- admin / LWH logins that don't get the missing + needs-review lists
  start_date   date not null,                      -- loads before this are never called missing
  max_total_gb numeric not null default 70,        -- all of Supabase storage; at this size BOL copies stop so dock photos keep room
  last_run     timestamptz,
  last_result  jsonb
);
create table if not exists public.cust_bols (
  id          uuid primary key default gen_random_uuid(),
  customer    text not null,
  ref         text not null,                       -- cust_unit_events.bill_to_ref
  file_key    text not null,                       -- upper-case file name without .pdf; one copy per name, ever
  file_name   text not null,
  path        text not null unique,
  bytes       bigint,
  scanned_at  timestamptz,
  added_at    timestamptz not null default now(),
  added_by    text not null default 'Scan folder',
  removed_at  timestamptz,
  removed_by  text,
  unique (customer, file_key)
);
create index if not exists cust_bols_ref on public.cust_bols (customer, upper(ref)) where removed_at is null;
create table if not exists public.cust_bol_unmatched (
  customer text not null, file_key text not null, file_name text not null, folder text,
  scanned_at timestamptz, first_seen timestamptz not null default now(), last_seen timestamptz not null default now(),
  primary key (customer, file_key)
);
create table if not exists public.cust_bol_alias (   -- a mistyped file name and the load it really belongs to
  customer text not null, file_key text not null, ref text,          -- ref null = ignore this file
  set_by text not null, set_at timestamptz not null default now(),
  primary key (customer, file_key)
);
alter table public.cust_bol_settings  enable row level security;
alter table public.cust_bols          enable row level security;
alter table public.cust_bol_unmatched enable row level security;
alter table public.cust_bol_alias     enable row level security;
revoke all on public.cust_bol_settings, public.cust_bols, public.cust_bol_unmatched, public.cust_bol_alias from anon, authenticated;

create or replace function public.cust_bol_key(p text) returns text language sql immutable set search_path to 'public' as
$$ select nullif(regexp_replace(regexp_replace(upper(trim(coalesce(p, ''))), '\.(PDF|JPE?G|PNG)$', ''), '\s+', ' ', 'g'), '') $$;

/* File name -> load. Exact Bill-To Ref, or (ARC / LRD style only) the one load whose ref is the name plus a trailer #.
   CFM and 801 numbers must match exactly: their endings (-3, -2) are different loads. */
create or replace function public.cust_bol_match(p_customer text, p_key text) returns text
language plpgsql stable security definer set search_path to 'public' as $$
declare r text; n int; begin
  select a.ref into r from cust_bol_alias a where a.customer = p_customer and a.file_key = p_key;
  if found then return r; end if;
  select min(e.bill_to_ref) into r from cust_unit_events e where e.customer = p_customer and upper(e.bill_to_ref) = p_key;
  if r is not null then return r; end if;
  if length(p_key) >= 8 and p_key !~ '^(CFM|801)' then
    select min(e.bill_to_ref), count(distinct upper(e.bill_to_ref)) into r, n
      from cust_unit_events e where e.customer = p_customer and starts_with(upper(e.bill_to_ref), p_key || '-');
    if n = 1 then return r; end if;
  end if;
  return null;
end $$;

create or replace function public.cust_bol_storage_gb() returns numeric language sql stable security definer set search_path to 'public' as
$$ select round(coalesce(sum((metadata->>'size')::bigint), 0) / 1e9, 2) from storage.objects $$;

/* APP02 job, step 1: here are the files in the folder; which ones do you want? */
create or replace function public.cust_bol_plan(p_customer text, p_files jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare c text := upper(trim(p_customer)); s cust_bol_settings; gb numeric := cust_bol_storage_gb(); up jsonb; un int; res jsonb;
begin
  select * into s from cust_bol_settings where customer = c;
  if not found then raise exception 'Signed BOLs are not set up for %.', c; end if;
  create temp table if not exists _bolf (k text, name text, folder text, at timestamptz, ref text) on commit drop;
  truncate _bolf;
  insert into _bolf
    select distinct on (k) k, name, folder, at, cust_bol_match(c, k) from (
      select cust_bol_key(f->>'name') k, f->>'name' as name, f->>'folder' folder, (f->>'modified')::timestamptz at
        from jsonb_array_elements(p_files) f) x
     where k is not null and not exists (select 1 from cust_bols b where b.customer = c and b.file_key = x.k)
     order by k, at desc;
  delete from cust_bol_unmatched u using _bolf f where u.customer = c and u.file_key = f.k and f.ref is not null;
  insert into cust_bol_unmatched (customer, file_key, file_name, folder, scanned_at)
    select c, k, name, folder, at from _bolf f where ref is null
       and not exists (select 1 from cust_bol_alias a where a.customer = c and a.file_key = f.k)
  on conflict (customer, file_key) do update set last_seen = now(), folder = excluded.folder;
  select count(*) into un from _bolf where ref is null;
  if gb >= s.max_total_gb then up := '[]'::jsonb;
  else select coalesce(jsonb_agg(jsonb_build_object('name', name, 'folder', folder, 'ref', ref,
         'path', c || '/scan/' || regexp_replace(k, '[^A-Z0-9_-]', '_', 'g') || '_' || left(md5(k), 6) || '.pdf') order by at), '[]'::jsonb)
         into up from _bolf where ref is not null;
  end if;
  res := jsonb_build_object('paused', gb >= s.max_total_gb, 'storage_gb', gb, 'unmatched', un, 'waiting', (select count(*) from _bolf where ref is not null));
  update cust_bol_settings set last_run = now(), last_result = res where customer = c;
  return res || jsonb_build_object('upload', up);
end $$;

/* After a file is in storage (job or app): put it on its load. */
create or replace function public.cust_bol_done(p_customer text, p_ref text, p_name text, p_path text, p_scanned timestamptz default null,
                                                p_user text default 'Scan folder', p_replace boolean default false) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare c text := upper(trim(p_customer)); k text := cust_bol_key(p_name); r text; sz bigint; new_id uuid;
begin
  if p_path not like c || '/%' then raise exception 'That file belongs to another customer.'; end if;
  select (metadata->>'size')::bigint into sz from storage.objects where bucket_id = 'cust-bols' and name = p_path;
  if not found then raise exception 'The file did not finish uploading. Try again.'; end if;
  select min(bill_to_ref) into r from cust_unit_events where customer = c and upper(bill_to_ref) = upper(trim(p_ref));
  if r is null then raise exception 'No load has the number %.', p_ref; end if;
  if p_user <> 'Scan folder' then k := k || ' [' || left(md5(p_path), 8) || ']'; end if;   -- app uploads never block a scan of the same name
  if p_replace then
    update cust_bols set removed_at = now(), removed_by = p_user where customer = c and upper(ref) = upper(r) and removed_at is null and path <> p_path;
  end if;
  insert into cust_bols (customer, ref, file_key, file_name, path, bytes, scanned_at, added_by)
    values (c, r, k, p_name, p_path, sz, coalesce(p_scanned, now()), p_user)
  on conflict (customer, file_key) do nothing returning id into new_id;
  return jsonb_build_object('ok', true, 'id', new_id, 'ref', r);
end $$;

/* A unit scanned to one load and then moved to another keeps its old outbound record; only the newest one counts. */
create or replace function public.cust_bol_moved(p_made_from bigint, p_lwh_id bigint, p_type text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select p_type = 'Outbound' and p_made_from is not null and exists (
    select 1 from cust_unit_events n where n.made_from = p_made_from and n.event_type = 'Outbound' and n.lwh_id > p_lwh_id) $$;

/* The Signed BOLs tab. p_staff also returns loads with no BOL. */
create or replace function public.cust_bol_list(p_customer text, p_query text, p_from date, p_to date, p_dir text, p_staff boolean, p_missing boolean) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare c text := upper(trim(p_customer)); q text := trim(coalesce(p_query, '')); lim int := 500; res jsonb;
        words boolean := q <> '' and q !~ '\d'; s cust_bol_settings;
begin
  select * into s from cust_bol_settings where customer = c;
  with tok as (select distinct upper(t) t from regexp_split_to_table(q, '[\s,;]+') t where not words and length(t) >= 3 limit 300),
  esc as (select t, replace(replace(replace(t, '\', '\\'), '%', '\%'), '_', '\_') e from tok),
  hit as (
    select distinct upper(e.bill_to_ref) r from cust_unit_events e, esc
     where e.customer = c and e.bill_to_ref is not null
       and (upper(e.bill_to_ref) like '%' || esc.e || '%' or e.inv_receipt::text = esc.t
            or ((upper(e.customer_id) like '%' || esc.e || '%' or e.lwh_id::text = esc.t or e.made_from::text = esc.t)
                and not cust_bol_moved(e.made_from, e.lwh_id, e.event_type)))
    union
    select distinct upper(e.bill_to_ref) from cust_order_numbers o, esc, cust_unit_events e
     where o.customer = c and upper(o.order_no) like esc.e || '%' and e.customer = c and e.event_type = 'Outbound'
       and cust3_ref_norm(e.bill_to_ref) = upper(o.ref)
    union
    select distinct upper(e.bill_to_ref) from cust_unit_events e where words and e.customer = c
       and (position(upper(q) in upper(coalesce(e.shipper, ''))) > 0 and e.event_type = 'Inbound'
         or position(upper(q) in upper(coalesce(e.consignee, ''))) > 0 and e.event_type = 'Outbound')),
  loads as (
    select min(e.bill_to_ref) ref, e.event_type direction, min(e.event_date) date, count(distinct e.lwh_id) filter (where not cust_bol_moved(e.made_from, e.lwh_id, e.event_type)) units,
           max(case when e.event_type = 'Inbound' then e.shipper else e.consignee end) party, max(e.carrier) carrier
      from cust_unit_events e
     where e.customer = c and e.bill_to_ref is not null
       and (case when q <> '' then upper(e.bill_to_ref) in (select r from hit) else e.event_date between p_from and p_to end)
       and (p_dir not in ('Inbound', 'Outbound') or e.event_type = p_dir)
     group by upper(e.bill_to_ref), e.event_type),
  full_ as (
    select l.*, (select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.file_name, 'scanned_at', b.scanned_at, 'by', b.added_by) order by b.scanned_at)
                   from cust_bols b where b.customer = c and upper(b.ref) = upper(l.ref) and b.removed_at is null) bols,
           (select string_agg(distinct o.order_no, ', ') from cust_order_numbers o
             where l.direction = 'Outbound' and o.customer = c and upper(o.ref) = cust3_ref_norm(l.ref)) order_no
      from loads l),
  shown as (select * from full_ where (bols is not null and not coalesce(p_missing, false))
                                   or (p_staff and bols is null and date >= s.start_date
                                       and (not coalesce(p_missing, false) or date < (now() at time zone 'America/Chicago')::date)))
  select jsonb_build_object('total', (select count(*) from shown), 'with_bol', (select count(*) from shown where bols is not null),
    'loads', coalesce((select jsonb_agg(to_jsonb(x) order by x.date desc, x.ref) from (select * from shown order by date desc, ref limit lim) x), '[]'::jsonb)) into res;
  return res;
end $$;

/* Refs that have a BOL, for the buttons on Transactions. */
create or replace function public.cust_bol_refs(p_customer text, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(distinct upper(b.ref)), '[]'::jsonb) from cust_bols b
   where b.customer = upper(trim(p_customer)) and b.removed_at is null
     and exists (select 1 from cust_unit_events e where e.customer = b.customer and upper(e.bill_to_ref) = upper(b.ref) and e.event_date between p_from and p_to) $$;

/* LWH only: copy job health, names that need a load, how many loads have no BOL. */
create or replace function public.cust_bol_review(p_customer text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('last_run', s.last_run, 'result', s.last_result, 'storage_gb', cust_bol_storage_gb(), 'max_gb', s.max_total_gb,
    'missing', (select count(*) from (select upper(e.bill_to_ref) r, min(e.event_date) d from cust_unit_events e
                  where e.customer = s.customer and e.bill_to_ref is not null group by 1, e.event_type) l
                 where l.d >= s.start_date and l.d < (now() at time zone 'America/Chicago')::date
                   and not exists (select 1 from cust_bols b where b.customer = s.customer and upper(b.ref) = l.r and b.removed_at is null)),
    'unmatched', coalesce((select jsonb_agg(jsonb_build_object('key', u.file_key, 'name', u.file_name, 'folder', u.folder, 'scanned_at', u.scanned_at) order by u.scanned_at desc)
                  from cust_bol_unmatched u where u.customer = s.customer and u.last_seen > now() - interval '60 days'), '[]'::jsonb))
  from cust_bol_settings s where s.customer = upper(trim(p_customer)) $$;

create or replace function public.cust_bol_assign(p_customer text, p_key text, p_ref text, p_user text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare c text := upper(trim(p_customer)); r text; begin
  if not exists (select 1 from cust_bol_unmatched where customer = c and file_key = p_key) then raise exception 'That file is no longer waiting.'; end if;
  if nullif(trim(coalesce(p_ref, '')), '') is not null then
    select min(bill_to_ref) into r from cust_unit_events where customer = c and upper(bill_to_ref) = upper(trim(p_ref));
    if r is null then raise exception 'No load has the number %.', p_ref; end if;
  end if;
  insert into cust_bol_alias (customer, file_key, ref, set_by) values (c, p_key, r, p_user)
    on conflict (customer, file_key) do update set ref = excluded.ref, set_by = excluded.set_by, set_at = now();
  delete from cust_bol_unmatched where customer = c and file_key = p_key;
  return jsonb_build_object('ok', true, 'ref', r);
end $$;

do $$ declare f record; begin
  for f in select oid::regprocedure p from pg_proc where pronamespace = 'public'::regnamespace and proname like 'cust\_bol\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
    execute format('grant execute on function %s to service_role', f.p);
  end loop; end $$;

insert into public.cust_bol_settings (customer, preview, hide_review, start_date)
values ('CFMOTO', array['Tim Jennings'], array['ArcBest'], '2026-11-30') on conflict (customer) do nothing;
-- three December names mistyped at the scanner; the right number is printed on each scan
insert into public.cust_bol_alias (customer, file_key, ref, set_by) values
  ('CFMOTO', 'CFM-26MX-N-CFM645', 'CFM-26MX-N-CFM645249-9', 'Checked against the scan'),
  ('CFMOTO', 'LD256940', 'LD9256940', 'Checked against the scan'),
  ('CFMOTO', '801326691-2', '801326991-2', 'Checked against the scan') on conflict do nothing;
