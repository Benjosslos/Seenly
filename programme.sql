-- Programme de visionnage : « À voir plus tard » et « Pas pour moi ». À coller une seule fois dans Supabase → SQL Editor.
-- Chaque membre ne voit que les siens.
create table public.envies (
  membre uuid not null default auth.uid() references public.membres on delete cascade,
  oeuvre bigint not null references public.oeuvres,
  refus boolean not null default false, -- vrai : pas pour moi
  mois date check (extract(day from mois) = 1), -- 1er jour du mois prévu ; vide : plus tard
  primary key (membre, oeuvre)
);
create index on public.envies (oeuvre);
revoke all on public.envies from anon, authenticated;
grant select, insert, update, delete on public.envies to authenticated;
alter table public.envies enable row level security;
create policy "les siennes" on public.envies for all to authenticated
  using (membre = (select auth.uid())) with check (membre = (select auth.uid()));
