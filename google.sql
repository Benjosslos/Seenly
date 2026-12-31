-- S'inscrire avec Google depuis un lien d'invitation. À coller une seule fois dans Supabase → SQL Editor, après invitation.sql.
-- Google ne transmet pas le mot d'invitation. La page le montre donc à la base juste avant : cela ouvre un passage, valable 10 minutes et pour une seule inscription Google.
create table if not exists prive.passages (id bigint generated always as identity primary key, fin timestamptz not null default now() + interval '10 minutes');
alter table prive.passages enable row level security;

create or replace function public.ouvrir_passage(p_mot text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from prive.invitation where mot = p_mot) then return false; end if;
  delete from prive.passages where fin < now();
  if (select count(*) from prive.passages) < 20 then insert into prive.passages default values; end if;
  return true;
end $$;
revoke execute on function public.ouvrir_passage from public;
grant execute on function public.ouvrir_passage to anon, authenticated;

-- Remplace la règle d'inscription d'invitation.sql. Le réglage du Hook ne change pas.
create or replace function public.verifier_invitation(event jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if exists (select from prive.invitation where mot = event -> 'user' -> 'user_metadata' ->> 'invitation') then
    return '{}';
  end if;
  if event -> 'user' -> 'app_metadata' ->> 'provider' = 'google' then
    delete from prive.passages where id = (select id from prive.passages where fin > now() order by fin limit 1 for update skip locked);
    if found then return '{}'; end if;
  end if;
  return '{"error": {"http_code": 403, "message": "Invitation non valable"}}';
end $$;
revoke execute on function public.verifier_invitation from public, anon, authenticated;
grant execute on function public.verifier_invitation to supabase_auth_admin;

-- Contrôle : si une ligne échoue, tout est annulé.
do $$
declare
  bon text := (select mot from prive.invitation);
  google jsonb := '{"user": {"app_metadata": {"provider": "google"}, "user_metadata": {}}}';
begin
  delete from prive.passages;
  assert public.verifier_invitation(google) -> 'error' is not null, 'Google passe sans invitation';
  assert not public.ouvrir_passage('faux') and not public.ouvrir_passage(null), 'un mauvais mot ouvre un passage';
  assert public.verifier_invitation(google) -> 'error' is not null, 'un mauvais mot laisse passer';
  assert public.ouvrir_passage(bon), 'le bon mot est refusé';
  assert public.verifier_invitation('{"user": {"app_metadata": {"provider": "email"}}}') -> 'error' is not null, 'un e-mail sans invitation passe';
  assert public.verifier_invitation(google) = '{}', 'Google est refusé malgré l''invitation';
  assert public.verifier_invitation(google) -> 'error' is not null, 'un passage sert deux fois';
  assert public.verifier_invitation(jsonb_build_object('user', jsonb_build_object('user_metadata', jsonb_build_object('invitation', bon)))) = '{}', 'l''inscription par e-mail ne marche plus';
  assert not has_function_privilege('anon', 'public.verifier_invitation(jsonb)', 'execute') and not has_function_privilege('authenticated', 'public.verifier_invitation(jsonb)', 'execute'), 'la règle est appelable';
  assert not has_schema_privilege('anon', 'prive', 'usage') and not has_schema_privilege('authenticated', 'prive', 'usage'), 'le mot est visible';
end $$;
select 'Prêt' as inscription_google;
