-- Model names for the CFMoto Daily Report email (Dec 27 2026). Item number -> model group from the item list; same key check as cust_email_report.
create or replace function public.cust_email_models(p_customer text, p_key text)
returns jsonb language plpgsql stable security definer set search_path to 'public', 'extensions' as $$
declare c text := upper(trim(p_customer));
begin
  if not exists (select 1 from cust_email_keys k where k.customer = c and k.key_hash = encode(digest(coalesce(p_key, ''), 'sha256'), 'hex')) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return coalesce((select jsonb_object_agg(upper(trim(item_number)), model_group) from cust_item_master where customer = c and coalesce(model_group, '') <> ''), '{}'::jsonb);
end $$;
revoke all on function public.cust_email_models(text, text) from public;
grant execute on function public.cust_email_models(text, text) to anon, authenticated, service_role;
