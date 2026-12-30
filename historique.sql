-- Date d'ajout de chaque titre, pour l'historique des amis. À coller une seule fois dans Supabase → SQL Editor.
-- Les titres déjà dans les listes restent sans date : on ne la connaît pas.
alter table public.avis add column ajoute_le timestamptz;
alter table public.avis alter column ajoute_le set default now();
select 'Prêt' as historique;
