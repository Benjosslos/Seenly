-- Prénom et nom des membres. À coller une seule fois dans Supabase → SQL Editor, après amis.sql.
-- À part de « membres », que tout le monde lit : un nom n'est lu que par soi, ses amis, et la personne à qui on envoie une demande.
create table public.identites (
  membre uuid primary key default auth.uid() references public.membres on delete cascade,
  prenom text not null check (char_length(trim(prenom)) between 1 and 40),
  nom text not null check (char_length(trim(nom)) between 1 and 40)
);
revoke all on public.identites from anon, authenticated;
grant select, insert (prenom, nom), update (prenom, nom) on public.identites to authenticated;
alter table public.identites enable row level security;
create policy "lire" on public.identites for select to authenticated using (
  membre = (select auth.uid())
  or exists (select from public.amis a where a.membre = identites.membre and a.ami = (select auth.uid()))
  or exists (select from public.amis a where a.ami = identites.membre and a.membre = (select auth.uid()) and a.acceptee)
);
create policy "écrire la sienne" on public.identites for insert to authenticated with check (membre = (select auth.uid()));
create policy "corriger la sienne" on public.identites for update to authenticated using (membre = (select auth.uid())) with check (membre = (select auth.uid()));

do $$
begin
  assert not has_table_privilege('anon', 'public.identites', 'select, insert, update, delete'), 'un visiteur a accès aux noms';
  assert not has_column_privilege('authenticated', 'public.identites', 'membre', 'insert, update'), 'un membre peut écrire le nom d''un autre';
  assert (select relrowsecurity from pg_class where oid = 'public.identites'::regclass), 'les règles d''accès sont éteintes';
end $$;
select 'Prêt' as identites;
