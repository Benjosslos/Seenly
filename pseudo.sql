-- Changer son pseudo. À coller une seule fois dans Supabase → SQL Editor.
grant update (pseudo) on public.membres to authenticated;
drop policy if exists "changer le sien" on public.membres;
create policy "changer le sien" on public.membres for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

do $$
begin
  assert not has_column_privilege('authenticated', 'public.membres', 'id', 'update'), 'un membre peut changer de compte';
  assert not has_column_privilege('anon', 'public.membres', 'pseudo', 'update'), 'un visiteur peut changer un pseudo';
  assert (select relrowsecurity from pg_class where oid = 'public.membres'::regclass), 'les règles d''accès sont éteintes';
end $$;
select 'Prêt' as pseudo;
