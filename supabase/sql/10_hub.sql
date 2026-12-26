-- CFMOTO 5.0: Ask, Models, Calendar, Bay map (cust_hub_data) and load securement sign-offs.
-- Only adds: two tables and one function. Nothing existing is changed. Read and written only by the cfmoto-hub edge function.
create table if not exists public.cust_hub_settings (
  customer   text primary key references public.cust_app_customers (code),
  layout     jsonb,                 -- Zero Street bays: {name, wh, doors, rows:[{name, bays, cap}]}
  training   jsonb,                 -- {title, url, minutes}
  link_key   text not null unique default replace(gen_random_uuid()::text, '-', ''),   -- in the no-PIN training link
  updated_by text,
  updated_at timestamptz not null default now()
);

create table if not exists public.cust_training_signoffs (
  id          bigint generated always as identity primary key,
  customer    text not null references public.cust_app_customers (code),
  client_id   uuid not null unique,  -- a retry after a dropped connection doesn't save twice
  person      text not null check (length(person) between 3 and 80),
  company     text not null check (length(company) between 1 and 80),
  role        text not null check (length(role) between 1 and 60),
  signature   text not null check (length(signature) < 200000),
  signed_date date not null default (now() at time zone 'America/Chicago')::date,
  form_no     text not null,
  video       jsonb,                 -- the video as it was when they signed
  watched_pct integer,               -- 100 = played through in the app; null = a link the app can only time
  via         text not null,         -- 'link' (no PIN) or the signed-in user's name
  created_at  timestamptz not null default now(),
  removed_at  timestamptz,
  removed_by  text
);
create index if not exists cust_training_signoffs_live on public.cust_training_signoffs (customer, created_at desc) where removed_at is null;

alter table public.cust_hub_settings enable row level security;
alter table public.cust_training_signoffs enable row level security;
revoke all on public.cust_hub_settings, public.cust_training_signoffs from anon, authenticated;

insert into public.cust_hub_settings (customer) values ('CFMOTO') on conflict (customer) do nothing;

-- units on hand + saved history (cust4_app_data) + dock bookings from today on + layout
create or replace function public.cust_hub_data(p_customer text)
returns jsonb language sql stable set search_path to 'public' as $$
  select public.cust4_app_data(p_customer) || jsonb_build_object(
    'layout', (select layout from public.cust_hub_settings where customer = p_customer),
    'bookings', case when p_customer = 'CFMOTO' then coalesce((   -- the dock app only books this account
      select jsonb_agg(jsonb_build_object('day', (a.start_at at time zone 'America/Chicago')::date, 'time', to_char(a.start_at at time zone 'America/Chicago', 'HH24:MI'),
                                          'dir', a.direction, 'ref', a.ref_no) order by a.start_at)
        from public.appt_appointments a
       where a.status in ('BOOKED', 'ARRIVED') and a.start_at >= ((now() at time zone 'America/Chicago')::date)::timestamp at time zone 'America/Chicago'), '[]'::jsonb) else '[]'::jsonb end)
$$;
revoke all on function public.cust_hub_data(text) from public, anon, authenticated;
grant execute on function public.cust_hub_data(text) to service_role;
