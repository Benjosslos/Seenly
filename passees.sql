-- « Je ne sais pas » dans À découvrir : retenu dans la base, pour que l'affiche ne revienne sur aucun appareil. À coller une seule fois dans Supabase → SQL Editor.
create table public.passees (
  membre uuid not null default auth.uid() references public.membres on delete cascade,
  cle text not null check (cle ~ '^(movie|tv|oeuvre|saga)/\d{1,12}$'), -- numéro TMDB, œuvre du catalogue ou saga
  quand timestamptz not null default now(),
  primary key (membre, cle)
);
revoke all on public.passees from anon, authenticated;
grant select, insert, delete on public.passees to authenticated;
alter table public.passees enable row level security;
create policy "les siennes" on public.passees for all to authenticated using (membre = (select auth.uid())) with check (membre = (select auth.uid()));

do $$
begin
  assert not has_table_privilege('anon', 'public.passees', 'select, insert, update, delete'), 'un visiteur a accès aux cartes passées';
  assert (select relrowsecurity from pg_class where oid = 'public.passees'::regclass), 'les règles d''accès sont éteintes';
end $$;
select 'Prêt' as cartes_passees;
