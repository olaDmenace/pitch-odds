-- Config reader for Edge Functions: secrets live in Vault, and this SECURITY DEFINER
-- function is the only door. Executable by service_role ONLY — anon/authenticated get
-- nothing, so the browser can never read config even by guessing names.

create or replace function public.get_config(secret_name text)
returns text
language sql
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets where name = secret_name limit 1;
$$;

revoke all on function public.get_config(text) from public;
revoke all on function public.get_config(text) from anon;
revoke all on function public.get_config(text) from authenticated;
grant execute on function public.get_config(text) to service_role;
