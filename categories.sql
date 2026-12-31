-- Bonne catégorie pour chaque titre : la fonction plateformes.js l'écrit dans la fiche, la base déplace le titre. À coller une seule fois dans Supabase → SQL Editor.
-- Animés : séries d'animé et leurs films. « Dessins animés », affiché « Animation » : films seulement, Ghibli compris.
-- Un titre déplacé garde l'avis et les épisodes de chacun, mais perd sa place : elle n'a plus de sens dans l'autre classement.
create or replace function public.corriger_categorie() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  o public.oeuvres;
begin
  if coalesce(new.fiche ->> 'type', '') not in ('Films', 'Séries', 'Animés', 'Dessins animés') then return null; end if;
  select * into o from public.oeuvres where id = new.oeuvre;
  if o.type = new.fiche ->> 'type' or exists (select from public.oeuvres where type = new.fiche ->> 'type' and lower(titre) = lower(o.titre)) then return null; end if; -- même nom déjà là-bas : ne rien casser
  update public.oeuvres set type = new.fiche ->> 'type' where id = o.id;
  update public.avis a set place = a.place - 1 from public.avis b, public.oeuvres x -- les suivants remontent
    where b.oeuvre = o.id and b.membre = a.membre and a.place > b.place and x.id = a.oeuvre and x.type = o.type;
  update public.avis set place = null where oeuvre = o.id and place is not null;
  return null;
end $$;
revoke execute on function public.corriger_categorie() from public, anon, authenticated;
create or replace trigger corriger_categorie after insert or update of fiche on public.plateformes for each row execute function public.corriger_categorie();
update public.plateformes set fiche = fiche where fiche ? 'type'; -- fiches déjà refaites, si la fonction a été collée avant

do $$
begin
  assert not has_function_privilege('authenticated', 'public.corriger_categorie()', 'execute'), 'un membre peut déplacer un titre';
  assert not has_table_privilege('authenticated', 'public.oeuvres', 'update'), 'un membre peut changer le catalogue';
end $$;
select 'Prêt' as categories;
