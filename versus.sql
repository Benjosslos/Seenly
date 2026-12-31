-- Versus : pour chaque titre de ma liste, ceux qu'il a battus en duel. À coller une seule fois dans Supabase → SQL Editor.
-- Les règles d'accès de « avis » s'appliquent : chacun ne modifie que les siens.
alter table public.avis add column if not exists duels bigint[] not null default '{}' check (cardinality(duels) <= 3000);

do $$
begin
  assert has_column_privilege('authenticated', 'public.avis', 'duels', 'update'), 'un membre ne peut pas répondre';
  assert not has_column_privilege('anon', 'public.avis', 'duels', 'select'), 'un visiteur peut lire';
  assert (select relrowsecurity from pg_class where oid = 'public.avis'::regclass), 'les règles d''accès sont éteintes';
end $$;
select 'Prêt' as versus;
