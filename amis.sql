-- Demandes d'amis et bouton « Inviter un ami ». À coller une seule fois dans Supabase → SQL Editor.
-- Personne n'est ami au départ : chacun envoie ses demandes, l'autre accepte ou refuse.

-- Une ligne par paire : « membre » a demandé, « ami » accepte. Refuser, annuler ou retirer efface la ligne.
create table public.amis (
  membre uuid not null default auth.uid() references public.membres on delete cascade,
  ami uuid not null references public.membres on delete cascade check (ami <> membre),
  acceptee boolean not null default false,
  prevenu text not null default '', -- dernière notification envoyée : « demande » ou « accepte »
  primary key (membre, ami)
);
create unique index on public.amis (least(membre, ami), greatest(membre, ami));
create index on public.amis (ami);
revoke all on public.amis from anon, authenticated;
grant select, delete, insert (ami), update (acceptee) on public.amis to authenticated;
grant select, update (prevenu) on public.amis to service_role;
alter table public.amis enable row level security;
create policy "lire les siens" on public.amis for select to authenticated using ((select auth.uid()) in (membre, ami));
create policy "demander" on public.amis for insert to authenticated with check (membre = (select auth.uid()));
create policy "accepter" on public.amis for update to authenticated using (ami = (select auth.uid())) with check (ami = (select auth.uid()));
create policy "retirer" on public.amis for delete to authenticated using ((select auth.uid()) in (membre, ami));

-- Lien d'invitation : seul le premier inscrit, qui a créé Seenly, le reçoit. Les autres reçoivent une réponse vide.
create or replace function public.lien_invitation() returns text
language sql stable security definer set search_path = '' as $$
  select mot from prive.invitation
  where (select auth.uid()) = (select u.id from auth.users u join public.membres m on m.id = u.id order by u.created_at limit 1)
$$;
revoke execute on function public.lien_invitation from public, anon;
grant execute on function public.lien_invitation to authenticated;

do $$
begin
  assert not has_table_privilege('anon', 'public.amis', 'select, insert, update, delete'), 'un visiteur a accès aux amis';
  assert not has_column_privilege('authenticated', 'public.amis', 'acceptee', 'insert'), 'une demande peut s''accepter toute seule';
  assert not has_column_privilege('authenticated', 'public.amis', 'membre', 'insert, update'), 'un membre peut demander au nom d''un autre';
  assert (select relrowsecurity from pg_class where oid = 'public.amis'::regclass), 'les règles d''accès sont éteintes';
  assert (select count(*) from prive.invitation) = 1, 'il faut un seul lien d''invitation';
  assert public.lien_invitation() is null, 'le lien est donné sans compte';
  assert not has_function_privilege('anon', 'public.lien_invitation()', 'execute'), 'un visiteur peut lire le lien';
end $$;
select 'Prêt. Bouton Inviter pour : ' || m.pseudo as amis from auth.users u join public.membres m on m.id = u.id order by u.created_at limit 1;
