-- Date du dernier avis donné sur chaque titre, pour les nouvelles des amis. À coller une seule fois dans Supabase → SQL Editor.
-- Changer un titre de place ne compte pas. Les avis déjà donnés restent sans date : on ne la connaît pas.
alter table public.avis add column donne_le timestamptz;
create function public.dater_avis() returns trigger language plpgsql set search_path = '' as $$
begin
  new.donne_le := now();
  return new;
end $$;
revoke execute on function public.dater_avis() from public, anon, authenticated;
create trigger dater_avis before update on public.avis for each row
  when ((old.note, old.forts, old.faibles, old.revoir, old.gouts) is distinct from (new.note, new.forts, new.faibles, new.revoir, new.gouts))
  execute function public.dater_avis();
select 'Prêt' as nouvelles;
