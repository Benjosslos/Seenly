-- Épisodes vus, cochés un par un. À coller une seule fois dans Supabase → SQL Editor.
-- Tout membre voit où en sont les autres ; chacun ne coche et ne décoche que les siens.
create table public.episodes (
  membre uuid not null default auth.uid() references public.membres on delete cascade,
  oeuvre bigint not null references public.oeuvres,
  saison smallint not null check (saison between 0 and 3000), -- 0 : épisodes spéciaux ; parfois une année
  episode smallint not null check (episode between 1 and 5000),
  vu_le timestamptz default now(), -- vide : vu avant d'être noté ici, date inconnue
  primary key (membre, oeuvre, saison, episode)
);
create index on public.episodes (oeuvre);

-- Une ligne par saison commencée : Supabase renvoie 1000 lignes au plus, trop peu pour lire les épisodes un par un.
-- security_invoker : la vue suit les droits de celui qui lit, pas ceux de son propriétaire.
create view public.progression with (security_invoker = true) as
  select membre, oeuvre, saison, array_agg(episode order by episode) as vus, max(vu_le) as dernier
  from public.episodes
  group by membre, oeuvre, saison;

revoke all on public.episodes, public.progression from anon, authenticated;
grant select, insert, delete on public.episodes to authenticated;
grant select on public.progression to authenticated;

alter table public.episodes enable row level security;
create policy "lire" on public.episodes for select to authenticated using (true);
create policy "cocher les siens" on public.episodes for insert to authenticated with check (membre = (select auth.uid()));
create policy "décocher les siens" on public.episodes for delete to authenticated using (membre = (select auth.uid()));

do $$
begin
  assert not has_table_privilege('anon', 'public.episodes', 'select, insert, update, delete'), 'un visiteur a accès aux épisodes';
  assert not has_table_privilege('anon', 'public.progression', 'select'), 'un visiteur peut lire la progression';
  assert not has_table_privilege('authenticated', 'public.episodes', 'update'), 'un membre peut réécrire un épisode';
  assert has_table_privilege('authenticated', 'public.episodes', 'insert'), 'un membre ne peut pas cocher';
  assert (select relrowsecurity from pg_class where oid = 'public.episodes'::regclass), 'les règles d''accès sont éteintes';
  assert (select 'security_invoker=true' = any (reloptions) from pg_class where oid = 'public.progression'::regclass), 'la vue ignore les droits';
end $$;
select 'Prêt' as episodes;
