-- Nouvelle interface : affiches et questionnaire plus précis. À coller une seule fois dans Supabase → SQL Editor.
alter table public.plateformes add column fiche jsonb; -- affiche, résumé, équipe, thèmes ; remplie par plateformes.js
alter table public.avis add column gouts jsonb not null default '{}' -- réponses qui servent aux conseils : encore, assez, personnes, ambiances, duree
  check (jsonb_typeof(gouts) = 'object' and pg_column_size(gouts) < 8000);

do $$
begin
  assert has_column_privilege('authenticated', 'public.avis', 'gouts', 'update'), 'un membre ne peut pas répondre';
  assert not has_column_privilege('authenticated', 'public.plateformes', 'fiche', 'update'), 'un membre peut changer une fiche';
  assert not has_column_privilege('anon', 'public.avis', 'gouts', 'select'), 'un visiteur peut lire';
end $$;
select count(*) as avis, count(*) filter (where gouts = '{}') as a_completer from public.avis;
