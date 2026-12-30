-- Base de Seenly. À coller une seule fois dans Supabase → SQL Editor.

create table public.membres (
  id uuid primary key default auth.uid() references auth.users on delete cascade,
  pseudo text not null unique check (char_length(trim(pseudo)) between 1 and 30)
);

-- Catalogue commun à tous les membres.
create table public.oeuvres (
  id bigint generated always as identity primary key,
  type text not null check (type in ('Films', 'Séries', 'Animés', 'Dessins animés')),
  titre text not null check (char_length(trim(titre)) between 1 and 120),
  suite_etat text check (suite_etat in ('attente', 'fini')),
  suite_texte text not null default '',
  forts text[] not null default '{}',   -- choix proposés dans le questionnaire
  faibles text[] not null default '{}',
  ajoute_par uuid default auth.uid() references public.membres on delete set null
);
create unique index on public.oeuvres (type, lower(titre));

create table public.avis (
  membre uuid not null default auth.uid() references public.membres on delete cascade,
  oeuvre bigint not null references public.oeuvres,
  place int,                            -- vide : encore dans la file d'attente
  forts text[] not null default '{}',
  faibles text[] not null default '{}',
  revoir text not null default '',      -- vide : questionnaire pas encore rempli
  ou_en text not null default '' check (char_length(ou_en) <= 200),
  note text not null default '' check (char_length(note) <= 2000),
  primary key (membre, oeuvre)
);
create index on public.avis (oeuvre);

-- Droits : un visiteur non connecté ne voit rien. Un membre lit tout et ne modifie que ce qui est à lui.
revoke all on public.membres, public.oeuvres, public.avis from anon, authenticated;
grant select, insert on public.membres to authenticated;
grant select, insert, delete on public.oeuvres to authenticated;
grant select, insert, update, delete on public.avis to authenticated;

alter table public.membres enable row level security;
alter table public.oeuvres enable row level security;
alter table public.avis enable row level security;

create policy "lire" on public.membres for select to authenticated using (true);
create policy "créer le sien" on public.membres for insert to authenticated with check (id = (select auth.uid()));

create policy "lire" on public.oeuvres for select to authenticated using (true);
create policy "ajouter" on public.oeuvres for insert to authenticated with check (ajoute_par = (select auth.uid()));
create policy "retirer la sienne" on public.oeuvres for delete to authenticated using (ajoute_par = (select auth.uid()));

create policy "lire" on public.avis for select to authenticated using (true);
create policy "ajouter le sien" on public.avis for insert to authenticated with check (membre = (select auth.uid()));
create policy "modifier le sien" on public.avis for update to authenticated
  using (membre = (select auth.uid())) with check (membre = (select auth.uid()));
create policy "retirer le sien" on public.avis for delete to authenticated using (membre = (select auth.uid()));

-- Enregistre l'ordre d'une catégorie en une fois : la 1re œuvre de la liste a la place 1, etc.
create function public.classer(p_oeuvres bigint[]) returns void
language sql security invoker set search_path = '' as $$
  update public.avis a set place = t.n
  from unnest(p_oeuvres) with ordinality as t (oeuvre, n)
  where a.membre = (select auth.uid()) and a.oeuvre = t.oeuvre;
$$;
revoke execute on function public.classer from public, anon;
grant execute on function public.classer to authenticated;

-- Appelée par .github/workflows/reveil.yml pour que l'offre gratuite ne mette pas la base en pause.
create function public.reveil() returns int language sql stable set search_path = '' as 'select 1';
revoke execute on function public.reveil from public;
grant execute on function public.reveil to anon;
