-- Lien d'invitation de Seenly. À coller dans Supabase → SQL Editor.
-- Chaque lancement fabrique un nouveau lien et annule l'ancien. Recoller ensuite google.sql, qui complète la règle d'inscription.
create schema if not exists prive; -- schéma que l'API ne montre pas
create table if not exists prive.invitation (mot text not null);
alter table prive.invitation enable row level security;

-- Appelée par Supabase avant chaque création de compte (Authentication → Hooks → Before User Created).
create or replace function public.verifier_invitation(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select from prive.invitation where mot = event -> 'user' -> 'user_metadata' ->> 'invitation') then
    return '{}';
  end if;
  return '{"error": {"http_code": 403, "message": "Invitation non valable"}}';
end $$;
revoke execute on function public.verifier_invitation from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.verifier_invitation to supabase_auth_admin;

delete from prive.invitation;
insert into prive.invitation values (left(replace(gen_random_uuid()::text, '-', ''), 16));

-- Contrôle : si une ligne échoue, tout est annulé.
do $$
declare bon text := (select mot from prive.invitation);
begin
  assert public.verifier_invitation(jsonb_build_object('user', jsonb_build_object('user_metadata', jsonb_build_object('invitation', bon)))) = '{}', 'le bon mot est refusé';
  assert public.verifier_invitation('{"user": {"user_metadata": {"invitation": "faux"}}}') -> 'error' is not null, 'un mauvais mot passe';
  assert public.verifier_invitation('{"user": {"user_metadata": {"invitation": null}}}') -> 'error' is not null, 'un mot vide passe';
  assert public.verifier_invitation('{"user": {}}') -> 'error' is not null, 'sans mot, ça passe';
  assert has_function_privilege('supabase_auth_admin', 'public.verifier_invitation(jsonb)', 'execute'), 'Supabase ne peut pas vérifier';
  assert not has_function_privilege('anon', 'public.verifier_invitation(jsonb)', 'execute'), 'un visiteur peut tester des mots';
  assert not has_function_privilege('authenticated', 'public.verifier_invitation(jsonb)', 'execute'), 'un membre peut tester des mots';
  assert not has_schema_privilege('anon', 'prive', 'usage') and not has_schema_privilege('authenticated', 'prive', 'usage'), 'le mot est visible';
end $$;

select 'https://benjosslos.github.io/Seenly/?invitation=' || mot as lien_a_envoyer from prive.invitation;
