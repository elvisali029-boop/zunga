-- Notifications push : à chaque événement du registre (paiement déclaré, confirmé, refusé, lancement…)
-- et rappels quotidiens (veille, jour J, retard, « c'est ton tour »), dans la langue de chacun.

-- pg_net (requêtes HTTP depuis la base) et pg_cron (tâche quotidienne) existent sur Supabase ;
-- les tests (PGlite) fournissent leur propre version de net.http_post et n'ont pas pg_cron.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
end $$;

-- ───────────── Langue de chacun ─────────────

alter table public.profils add column langue text not null default 'fr' check (langue in ('fr', 'sw', 'ln'));
grant update (langue) on public.profils to authenticated;

-- ───────────── Appareils inscrits ─────────────

create table public.appareils_push (
  endpoint text primary key check (endpoint ~ '^https://'),
  utilisateur uuid not null references auth.users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  cree_le timestamptz not null default now()
);
create index on public.appareils_push (utilisateur);
alter table public.appareils_push enable row level security;
create policy "mes appareils" on public.appareils_push for select to authenticated using (utilisateur = auth.uid());
grant select on public.appareils_push to authenticated;

-- Inscrire ce navigateur (un appareil partagé passe au dernier compte connecté).
create or replace function public.inscrire_appareil(point text, cle text, secret text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.exiger_connexion();
  insert into public.appareils_push (endpoint, utilisateur, p256dh, auth)
  values (point, auth.uid(), cle, secret)
  on conflict (endpoint) do update set utilisateur = excluded.utilisateur, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

create or replace function public.retirer_appareil(point text) returns void
language sql security definer set search_path = '' as $$
  delete from public.appareils_push where endpoint = point and utilisateur = auth.uid();
$$;

revoke all on function public.inscrire_appareil(text, text, text), public.retirer_appareil(text) from public, anon;
grant execute on function public.inscrire_appareil(text, text, text), public.retirer_appareil(text) to authenticated;

-- ───────────── Envoi ─────────────

-- Adresse de la fonction « push » et secret partagé, remplis hors migration.
create table private.reglages (cle text primary key, valeur text not null);

-- Textes des notifications. {x} est remplacé par la valeur de la clé x.
create table private.textes (cle text not null, langue text not null, modele text not null, primary key (cle, langue));
insert into private.textes (cle, langue, modele) values
  ('membre_entre', 'fr', '{nom} a rejoint la tontine.'),
  ('membre_entre', 'sw', '{nom} amejiunga na mchango.'),
  ('membre_entre', 'ln', '{nom} akoti na likelemba.'),
  ('groupe_demarre', 'fr', 'C''est parti ! Tu passes en position {pos} sur {n}.'),
  ('groupe_demarre', 'sw', 'Tumeanza! Zamu yako ni ya {pos} kati ya {n}.'),
  ('groupe_demarre', 'ln', 'Tobandi! Ozali na esika ya {pos} kati na {n}.'),
  ('cotisation_declaree', 'fr', '{nom} dit avoir payé (tour {tour}). Confirme quand tu as reçu.'),
  ('cotisation_declaree', 'sw', '{nom} anasema amelipa (zamu {tour}). Thibitisha ukipokea.'),
  ('cotisation_declaree', 'ln', '{nom} alobi afuti (tour {tour}). Ndima soki ozwi yango.'),
  ('cotisation_confirmee', 'fr', 'Ton paiement du tour {tour} est confirmé.'),
  ('cotisation_confirmee', 'sw', 'Malipo yako ya zamu {tour} yamethibitishwa.'),
  ('cotisation_confirmee', 'ln', 'Mbongo na yo ya tour {tour} endimami.'),
  ('cotisation_refusee', 'fr', 'Ton paiement du tour {tour} a été refusé. Vérifie et renvoie-le.'),
  ('cotisation_refusee', 'sw', 'Malipo yako ya zamu {tour} yamekataliwa. Hakikisha na utume tena.'),
  ('cotisation_refusee', 'ln', 'Mbongo na yo ya tour {tour} eboyami. Tala lisusu mpe tinda yango.'),
  ('groupe_termine', 'fr', 'Tontine terminée : tout le monde a reçu sa part.'),
  ('groupe_termine', 'sw', 'Mchango umekamilika: kila mtu amepokea sehemu yake.'),
  ('groupe_termine', 'ln', 'Likelemba esili: moto nyonso azwi eteni na ye.'),
  ('rappel_veille', 'fr', 'Demain : {montant} à envoyer à {benef}.'),
  ('rappel_veille', 'sw', 'Kesho: tuma {montant} kwa {benef}.'),
  ('rappel_veille', 'ln', 'Lobi: tinda {montant} epai ya {benef}.'),
  ('rappel_jour', 'fr', 'Aujourd''hui : {montant} à envoyer à {benef}.'),
  ('rappel_jour', 'sw', 'Leo: tuma {montant} kwa {benef}.'),
  ('rappel_jour', 'ln', 'Lelo: tinda {montant} epai ya {benef}.'),
  ('rappel_retard', 'fr', 'En retard : ta cotisation pour {benef} était due hier.'),
  ('rappel_retard', 'sw', 'Umechelewa: mchango wako kwa {benef} ulitakiwa jana.'),
  ('rappel_retard', 'ln', 'Ozali na retard: mbongo na yo mpo na {benef} esengelaki lobi eleki.'),
  ('ton_tour', 'fr', 'C''est ton tour aujourd''hui : tu reçois {pot}.'),
  ('ton_tour', 'sw', 'Leo ni zamu yako: unapokea {pot}.'),
  ('ton_tour', 'ln', 'Lelo ezali tour na yo: okozwa {pot}.');

create or replace function private.texte(p_cle text, p_langue text, v jsonb) returns text
language plpgsql stable set search_path = '' as $$
declare t text; k text;
begin
  select modele into t from private.textes where cle = p_cle and langue = p_langue;
  if t is null then select modele into t from private.textes where cle = p_cle and langue = 'fr'; end if;
  for k in select jsonb_object_keys(v) loop
    t := replace(t, '{' || k || '}', coalesce(v ->> k, ''));
  end loop;
  return t;
end $$;

create or replace function private.argent(montant bigint, devise text) returns text
language sql immutable as $$
  select replace(to_char(montant, 'FM999,999,999,999'), ',', ' ') || case devise when 'USD' then ' $' else ' FC' end
$$;

-- Demande l'envoi à la fonction « push », une requête par langue (asynchrone : part si la transaction aboutit).
-- p_valeurs peut contenir une valeur par destinataire : {"<uuid>": {"pos": 3}} fusionnée avec p_communes.
create or replace function private.envoyer_push(
  p_qui uuid[], p_titre text, p_cle text, p_communes jsonb, p_lien text, p_valeurs jsonb default '{}'
) returns void language plpgsql security definer set search_path = '' as $$
declare
  adresse text := (select valeur from private.reglages where cle = 'push_url');
  secret text := (select valeur from private.reglages where cle = 'push_secret');
  r record;
begin
  if adresse is null or secret is null or coalesce(cardinality(p_qui), 0) = 0 then return; end if;
  for r in
    select p.langue, array_agg(p.id) as ids, private.texte(p_cle, p.langue, p_communes || coalesce(p_valeurs -> p.id::text, '{}')) as texte
    from public.profils p
    where p.id = any (p_qui) and exists (select 1 from public.appareils_push a where a.utilisateur = p.id)
    group by p.langue, 3
  loop
    perform net.http_post(
      url := adresse,
      body := jsonb_build_object('destinataires', to_jsonb(r.ids), 'titre', p_titre, 'texte', r.texte, 'lien', p_lien),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-zunga-secret', secret)
    );
  end loop;
end $$;

-- ───────────── Événements du registre → notifications ─────────────

create or replace function private.notifier() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  g public.groupes;
  lien text := '/groupe/' || new.groupe_id;
  nom text := coalesce((select p.nom from public.profils p where p.id = new.acteur), '');
  tour int := (new.details ->> 'tour')::int;
  qui uuid[];
  valeurs jsonb := '{}';
begin
  select * into g from public.groupes where id = new.groupe_id;

  if new.action = 'membre_entre' then
    select array_agg(utilisateur_id) into qui from public.membres
     where groupe_id = g.id and role = 'responsable' and utilisateur_id <> new.acteur;

  elsif new.action = 'groupe_demarre' then
    select array_agg(utilisateur_id), jsonb_object_agg(utilisateur_id::text, jsonb_build_object('pos', position))
      into qui, valeurs
      from public.membres where groupe_id = g.id;
    perform private.envoyer_push(qui, g.nom, 'groupe_demarre', jsonb_build_object('n', g.taille), lien, valeurs);
    return null;

  elsif new.action = 'cotisation_declaree' then
    -- Le bénéficiaire du tour et les responsables, sauf celui qui a payé.
    select array_agg(distinct u) into qui from (
      select t.beneficiaire as u from public.tours t where t.groupe_id = g.id and t.numero = tour
      union select m.utilisateur_id from public.membres m where m.groupe_id = g.id and m.role = 'responsable'
    ) x where u <> new.acteur;

  elsif new.action in ('cotisation_confirmee', 'cotisation_refusee') then
    qui := array[(new.details ->> 'membre')::uuid];

  elsif new.action = 'groupe_termine' then
    select array_agg(utilisateur_id) into qui from public.membres where groupe_id = g.id;

  else
    return null;
  end if;

  perform private.envoyer_push(qui, g.nom, new.action, jsonb_build_object('nom', nom, 'tour', tour), lien);
  return null;
end $$;

create trigger notifier after insert on public.journal for each row execute function private.notifier();

-- ───────────── Rappels quotidiens ─────────────

-- Un rappel de chaque sorte au plus une fois par tour et par personne.
create table private.rappels_envoyes (
  tour_id uuid not null references public.tours (id) on delete cascade,
  membre uuid not null,
  genre text not null,
  le timestamptz not null default now(),
  primary key (tour_id, membre, genre)
);

-- Lancée chaque matin. Renvoie le nombre de rappels envoyés.
create or replace function private.envoyer_rappels(p_jour date default current_date) returns int
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  -- Ceux qui doivent payer : veille, jour J, lendemain (retard).
  for r in
    with a_faire as (
      select t.id as tour_id, t.groupe_id, g.nom, g.montant, g.devise, t.beneficiaire, m.utilisateur_id as membre,
             case t.echeance - p_jour when 1 then 'rappel_veille' when 0 then 'rappel_jour' else 'rappel_retard' end as genre
      from public.tours t
      join public.groupes g on g.id = t.groupe_id and g.statut = 'en_cours'
      join public.membres m on m.groupe_id = t.groupe_id and m.utilisateur_id <> t.beneficiaire
      where t.echeance - p_jour in (1, 0, -1)
        and not exists (select 1 from public.cotisations c
                        where c.tour_id = t.id and c.membre = m.utilisateur_id and c.statut in ('declaree', 'confirmee'))
    ), nouveaux as (
      insert into private.rappels_envoyes (tour_id, membre, genre)
      select tour_id, membre, genre from a_faire
      on conflict do nothing
      returning tour_id, membre, genre
    )
    select a.*, p.nom as benef from a_faire a
    join nouveaux using (tour_id, membre, genre)
    join public.profils p on p.id = a.beneficiaire
  loop
    perform private.envoyer_push(array[r.membre], r.nom, r.genre,
      jsonb_build_object('montant', private.argent(r.montant, r.devise), 'benef', r.benef), '/groupe/' || r.groupe_id);
    n := n + 1;
  end loop;

  -- Le bénéficiaire, le jour J.
  for r in
    with nouveaux as (
      insert into private.rappels_envoyes (tour_id, membre, genre)
      select t.id, t.beneficiaire, 'ton_tour' from public.tours t
      join public.groupes g on g.id = t.groupe_id and g.statut = 'en_cours'
      where t.echeance = p_jour
      on conflict do nothing
      returning tour_id
    )
    select t.groupe_id, t.beneficiaire, g.nom, g.montant::bigint * (g.taille - 1) as pot, g.devise
    from nouveaux x join public.tours t on t.id = x.tour_id join public.groupes g on g.id = t.groupe_id
  loop
    perform private.envoyer_push(array[r.beneficiaire], r.nom, 'ton_tour',
      jsonb_build_object('pot', private.argent(r.pot, r.devise)), '/groupe/' || r.groupe_id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- 5 h UTC = 7 h à Goma.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('zunga-rappels', '0 5 * * *', 'select private.envoyer_rappels()');
  end if;
end $$;
