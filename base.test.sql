-- Vérifie les droits avec deux faux membres, puis annule tout : rien ne reste dans la base.
-- À coller dans Supabase → SQL Editor, après base.sql, programme.sql et episodes.sql. « Success » : tout va bien. Sinon, l'erreur dit ce qui cloche.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'a@test.invalid'),
  ('00000000-0000-4000-8000-00000000000b', 'b@test.invalid');

set local role authenticated;

-- Membre A : ajoute un titre, le classe.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}';
insert into public.membres (pseudo) values ('Test A');
insert into public.oeuvres (type, titre) values ('Films', 'Titre de test A');
insert into public.avis (oeuvre, note) select id, 'avis de A' from public.oeuvres where titre = 'Titre de test A';
select public.classer(array(select id from public.oeuvres where titre = 'Titre de test A'));
insert into public.envies (oeuvre, mois) select id, '2027-01-01' from public.oeuvres where titre = 'Titre de test A';
insert into public.episodes (oeuvre, saison, episode) select id, 1, n from public.oeuvres cross join generate_series(1, 3) n where titre = 'Titre de test A';

-- Membre B : lit tout, mais ne touche à rien de A.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}';
insert into public.membres (pseudo) values ('Test B');
insert into public.oeuvres (type, titre) values ('Films', 'Titre de test B');
do $$
declare
  a constant uuid := '00000000-0000-4000-8000-00000000000a';
  n int;
begin
  select count(*) into n from public.avis where membre = a and note = 'avis de A' and place = 1;
  assert n = 1, 'B devrait lire l''avis de A, classé 1er';

  update public.avis set note = 'changé par B' where membre = a;
  get diagnostics n = row_count;
  assert n = 0, 'B a pu modifier un avis de A';

  delete from public.avis where membre = a;
  get diagnostics n = row_count;
  assert n = 0, 'B a pu effacer un avis de A';

  delete from public.oeuvres where titre = 'Titre de test A';
  get diagnostics n = row_count;
  assert n = 0, 'B a pu effacer un titre ajouté par A';

  select count(*) into n from public.progression where membre = a and saison = 1 and vus = '{1,2,3}' and dernier is not null;
  assert n = 1, 'B devrait voir les 3 épisodes cochés par A';

  delete from public.episodes where membre = a;
  get diagnostics n = row_count;
  assert n = 0, 'B a pu décocher les épisodes de A';

  begin
    insert into public.episodes (membre, oeuvre, saison, episode) select a, id, 1, 4 from public.oeuvres where titre = 'Titre de test A';
    assert false, 'B a pu cocher au nom de A';
  exception when insufficient_privilege then null;
  end;

  insert into public.episodes (oeuvre, saison, episode, vu_le) select id, 1, 1, null from public.oeuvres where titre = 'Titre de test A';
  insert into public.episodes (oeuvre, saison, episode) select id, 1, 1 from public.oeuvres where titre = 'Titre de test A' on conflict do nothing;
  delete from public.episodes where membre = (select auth.uid());
  get diagnostics n = row_count;
  assert n = 1, 'B devrait décocher son épisode, compté une seule fois';

  select count(*) into n from public.envies where membre = a;
  assert n = 0, 'B voit le programme de A';

  update public.envies set mois = null where membre = a;
  get diagnostics n = row_count;
  assert n = 0, 'B a pu modifier le programme de A';

  delete from public.envies where membre = a;
  get diagnostics n = row_count;
  assert n = 0, 'B a pu effacer le programme de A';

  begin
    insert into public.envies (membre, oeuvre) select a, id from public.oeuvres where titre = 'Titre de test B';
    assert false, 'B a pu écrire dans le programme de A';
  exception when insufficient_privilege then null;
  end;

  insert into public.envies (oeuvre) select id from public.oeuvres where titre = 'Titre de test A';
  select count(*) into n from public.envies;
  assert n = 1, 'B devrait voir son programme, et seulement le sien';

  begin
    insert into public.avis (membre, oeuvre) select a, id from public.oeuvres where titre = 'Titre de test B';
    assert false, 'B a pu écrire un avis au nom de A';
  exception when insufficient_privilege then null;
  end;

  insert into public.avis (oeuvre) select id from public.oeuvres where titre = 'Titre de test B';
  begin
    update public.avis set membre = a where membre = (select auth.uid());
    assert false, 'B a pu donner son avis à A';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Visiteur non connecté : ne voit rien.
set local request.jwt.claims = '{"role":"anon"}';
set local role anon;
do $$
declare t text;
begin
  foreach t in array array['membres', 'oeuvres', 'avis', 'envies', 'episodes', 'progression'] loop
    begin
      execute format('select 1 from public.%I limit 1', t);
      assert false, 'Un visiteur peut lire ' || t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  assert public.reveil() = 1, 'reveil() ne répond pas';
end $$;

rollback;
