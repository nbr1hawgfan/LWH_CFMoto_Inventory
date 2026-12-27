-- Warehouse picker in the phone version (Dec 27 2026). Adds three things to cust_hub_data; everything already there is unchanged:
--   bookings[].wh  the building a dock appointment is for
--   ev_wh          { control #: warehouse } for saved in / out history that did NOT happen at WHSE30 (kept short on purpose)
--   whs            the buildings this customer has units, history or live bookings in: [{ code, name, short }] from cust_app_locations
create or replace function public.cust_hub_data(p_customer text)
returns jsonb language sql stable set search_path to 'public' as $$
  with ev as (select lwh_id, split_part(trim(coalesce(location, '')), ' ', 1) wh from public.cust_unit_events
               where customer = p_customer and event_date >= current_date - 1100),
  bk as (select a.start_at, a.direction, a.ref_no, case s.code when 'hwy45' then 'WHSE30' when 'zero' then 'LWHZE' else upper(s.code) end wh
           from public.appt_appointments a left join public.appt_settings s on s.id = a.site_id
          where p_customer = 'CFMOTO' and a.status in ('BOOKED', 'ARRIVED')   -- the dock app only books this account
            and a.start_at >= ((now() at time zone 'America/Chicago')::date)::timestamp at time zone 'America/Chicago'),
  d as (select public.cust4_app_data(p_customer) j),
  used as (select distinct r ->> 11 wh from d, jsonb_array_elements(d.j -> 'inv') r union select distinct wh from ev union select distinct wh from bk)
  select d.j || jsonb_build_object(
    'layout', (select layout from public.cust_hub_settings where customer = p_customer),
    'bookings', coalesce((select jsonb_agg(jsonb_build_object('day', (start_at at time zone 'America/Chicago')::date, 'time', to_char(start_at at time zone 'America/Chicago', 'HH24:MI'),
                                          'dir', direction, 'ref', ref_no, 'wh', wh) order by start_at) from bk), '[]'::jsonb),
    'ev_wh', coalesce((select jsonb_object_agg(lwh_id, wh) from ev where wh not in ('', 'WHSE30')), '{}'::jsonb),
    'whs', coalesce((select jsonb_agg(jsonb_build_object('code', l.code, 'name', l.name, 'short', l.short_name) order by l.sort_order)
                       from public.cust_app_locations l where l.code in (select wh from used)), '[]'::jsonb))
  from d
$$;
revoke all on function public.cust_hub_data(text) from public, anon, authenticated;
grant execute on function public.cust_hub_data(text) to service_role;
