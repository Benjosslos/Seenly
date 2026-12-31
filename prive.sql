-- Listes réservées aux amis. À coller une seule fois dans Supabase → SQL Editor, après amis.sql et notifications.sql.
-- Je lis : ce qui est à moi, à mes amis, et à qui me demande en ami (pour voir son profil avant de répondre).
do $$
declare
  moi text := '(select auth.uid())';
  visibles text := format('(select case when a.membre = %1$s then a.ami else a.membre end from public.amis a where %1$s in (a.membre, a.ami) and (a.acceptee or a.ami = %1$s))', moi);
  amis text := format('(select case when a.membre = %1$s then a.ami else a.membre end from public.amis a where %1$s in (a.membre, a.ami) and a.acceptee)', moi);
begin
  execute format('alter policy "lire" on public.avis using (membre = %s or membre in %s)', moi, visibles);
  execute format('alter policy "lire" on public.episodes using (membre = %s or membre in %s)', moi, visibles);
  execute format('alter policy "lire" on public.reactions using (%1$s in (membre, auteur) or (membre in %2$s and auteur in %2$s))', moi, visibles);
  execute format('alter policy "ajouter la sienne" on public.reactions with check (membre = %s and auteur in %s)', moi, amis);

  assert not exists (select from pg_policies where schemaname = 'public' and tablename in ('avis', 'episodes', 'reactions') and cmd = 'SELECT' and qual = 'true'), 'des listes restent ouvertes';
  assert (select bool_and(relrowsecurity) from pg_class where oid in ('public.avis'::regclass, 'public.episodes'::regclass, 'public.reactions'::regclass, 'public.amis'::regclass)), 'les règles d''accès sont éteintes';
end $$;
select 'Prêt' as listes_privees;
