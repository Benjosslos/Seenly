-- Plateformes en France sous chaque titre. À coller une seule fois dans Supabase → SQL Editor.
-- Table remplie par la fonction serveur plateformes.js ; les membres peuvent seulement la lire.
create table public.plateformes (
  oeuvre bigint primary key references public.oeuvres on delete cascade,
  genre text check (genre in ('movie', 'tv')),
  tmdb int,                             -- numéro TMDB ; vide : titre introuvable. Mauvais film ? Le corriger ici.
  nom text not null default '',         -- titre trouvé sur TMDB ; vide : pas encore cherché
  streaming text[] not null default '{}',
  achat text[] not null default '{}',
  lien text,
  maj timestamptz not null default 'epoch'
);
revoke all on public.plateformes from anon, authenticated;
grant select on public.plateformes to authenticated;
grant select, insert, update on public.plateformes to service_role;
alter table public.plateformes enable row level security;
create policy "lire" on public.plateformes for select to authenticated using (true);

do $$
begin
  assert not has_table_privilege('anon', 'public.plateformes', 'select'), 'un visiteur peut lire';
  assert not has_table_privilege('authenticated', 'public.plateformes', 'insert, update, delete'), 'un membre peut écrire';
  assert has_table_privilege('service_role', 'public.plateformes', 'insert'), 'la fonction ne peut pas écrire';
end $$;
