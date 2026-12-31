-- Réactions entre amis, et notifications. À coller une seule fois dans Supabase → SQL Editor, avant la nouvelle version de plateformes.js.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Un cœur et une réponse par membre, sur ce qu'un ami (auteur) a regardé, ajouté ou commenté.
create table public.reactions (
  membre uuid not null default auth.uid() references public.membres on delete cascade,
  auteur uuid not null references public.membres on delete cascade check (auteur <> membre),
  oeuvre bigint not null references public.oeuvres on delete cascade,
  coeur boolean not null default false,
  texte text not null default '' check (char_length(texte) <= 200),
  fait_le timestamptz not null default now(),
  prevenu text not null default '', -- dernière notification envoyée : « coeur » ou « texte »
  primary key (membre, auteur, oeuvre)
);
create function public.dater_reaction() returns trigger language plpgsql set search_path = '' as $$
begin
  new.fait_le := now();
  return new;
end $$;
revoke execute on function public.dater_reaction() from public, anon, authenticated;
create trigger dater_reaction before update of coeur, texte on public.reactions for each row execute function public.dater_reaction();

-- Un appareil à prévenir par ligne. Seules les adresses des vrais services de notification sont acceptées.
create table public.abonnements (
  endpoint text primary key check (char_length(endpoint) <= 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com|[a-z0-9.-]+\.push\.apple\.com)/'),
  membre uuid not null default auth.uid() references public.membres on delete cascade,
  p256dh text not null check (char_length(p256dh) between 80 and 100),
  auth text not null check (char_length(auth) between 20 and 30)
);
create index on public.abonnements (membre);

-- Sorties déjà annoncées, et réglages : lus par la fonction serveur seulement. Elle crée elle-même ses clés d'envoi.
create table public.annonces (
  membre uuid references public.membres on delete cascade,
  oeuvre bigint references public.oeuvres on delete cascade,
  jour date,
  primary key (membre, oeuvre, jour)
);
create table public.reglages (
  id boolean primary key default true check (id),
  jeton uuid not null default gen_random_uuid(), -- prouve que l'appel du soir vient de cette base
  cles jsonb
);
insert into public.reglages default values;

revoke all on public.reactions, public.abonnements, public.annonces, public.reglages from anon, authenticated;
grant select, insert (membre, auteur, oeuvre, coeur, texte), update (membre, auteur, oeuvre, coeur, texte) on public.reactions to authenticated;
grant select, insert, update, delete on public.abonnements to authenticated;
grant select, insert, update, delete on public.reactions, public.abonnements, public.annonces, public.reglages to service_role;
grant select on public.membres, public.oeuvres, public.avis, public.envies, public.episodes, public.progression to service_role;
alter table public.reactions enable row level security;
alter table public.abonnements enable row level security;
alter table public.annonces enable row level security;
alter table public.reglages enable row level security;
create policy "lire" on public.reactions for select to authenticated using (true);
create policy "ajouter la sienne" on public.reactions for insert to authenticated with check (membre = (select auth.uid()));
create policy "modifier la sienne" on public.reactions for update to authenticated using (membre = (select auth.uid())) with check (membre = (select auth.uid()));
create policy "les siens" on public.abonnements for all to authenticated using (membre = (select auth.uid())) with check (membre = (select auth.uid()));

-- Chaque soir de 16 h à 16 h 50, heure universelle (17 h en hiver en France, 18 h en été) : six passages, chacun relit une partie des fiches.
select cron.schedule('seenly-sorties', '*/10 16 * * *', $$
  select net.http_post(url := 'https://rdlrkoqxqfpoqkvuthhx.supabase.co/functions/v1/plateformes',
    body := jsonb_build_object('sorties', (select jeton from public.reglages)), timeout_milliseconds := 60000)
$$);

do $$
begin
  assert not has_table_privilege('authenticated', 'public.reglages', 'select'), 'un membre peut lire les réglages';
  assert not has_table_privilege('anon', 'public.reactions', 'select'), 'un visiteur peut lire';
  assert not has_column_privilege('authenticated', 'public.reactions', 'prevenu', 'update'), 'un membre peut relancer des notifications';
end $$;
select 'Prêt' as notifications;
