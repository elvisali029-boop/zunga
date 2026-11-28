-- Zunga : tontines (cotisations tournantes).
-- Toute écriture passe par des fonctions (RPC) qui vérifient les droits :
-- les tables n'ont aucune politique d'insertion, de modification ni de suppression.

create schema if not exists private;

-- Code d'invitation lisible : 8 caractères sans 0/O/1/I.
create or replace function private.nouveau_code() returns text
language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 8)
$$;

-- ───────────── Tables ─────────────

create table public.profils (
  id uuid primary key references auth.users (id) on delete cascade,
  nom text not null default '' check (char_length(nom) <= 60),
  telephone text check (telephone ~ '^\+?[0-9 ]{6,20}$'),
  cree_le timestamptz not null default now()
);

create table public.groupes (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (char_length(trim(nom)) between 2 and 60),
  montant integer not null check (montant > 0 and montant <= 100000000),
  devise text not null default 'USD' check (devise in ('USD', 'CDF')),
  frequence text not null check (frequence in ('hebdo', 'quinzaine', 'mensuel')),
  debut date not null,
  taille smallint not null check (taille between 2 and 50),
  statut text not null default 'ouvert' check (statut in ('ouvert', 'en_cours', 'termine')),
  code text not null unique default private.nouveau_code(),
  cree_par uuid not null references auth.users (id),
  cree_le timestamptz not null default now()
);

create table public.membres (
  groupe_id uuid not null references public.groupes (id) on delete cascade,
  utilisateur_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'membre' check (role in ('responsable', 'membre')),
  position smallint,
  rejoint_le timestamptz not null default now(),
  primary key (groupe_id, utilisateur_id),
  unique (groupe_id, position)
);
create index on public.membres (utilisateur_id);

create table public.tours (
  id uuid primary key default gen_random_uuid(),
  groupe_id uuid not null references public.groupes (id) on delete cascade,
  numero smallint not null,
  beneficiaire uuid not null references auth.users (id),
  echeance date not null,
  unique (groupe_id, numero)
);

create table public.cotisations (
  id uuid primary key default gen_random_uuid(),
  tour_id uuid not null references public.tours (id) on delete cascade,
  membre uuid not null references auth.users (id),
  statut text not null default 'declaree' check (statut in ('declaree', 'confirmee', 'refusee')),
  note text check (char_length(note) <= 200),
  declaree_le timestamptz not null default now(),
  traitee_le timestamptz,
  traitee_par uuid references auth.users (id),
  unique (tour_id, membre)
);

-- Registre : on peut seulement y ajouter des lignes.
create table public.journal (
  id bigint generated always as identity primary key,
  groupe_id uuid not null references public.groupes (id) on delete cascade,
  acteur uuid references auth.users (id),
  action text not null,
  details jsonb not null default '{}',
  le timestamptz not null default now()
);
create index on public.journal (groupe_id, id desc);

-- ───────────── Outils internes ─────────────

create or replace function private.est_membre(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membres where groupe_id = g and utilisateur_id = auth.uid())
$$;

create or replace function private.est_responsable(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membres
                 where groupe_id = g and utilisateur_id = auth.uid() and role = 'responsable')
$$;

-- Deux personnes qui partagent au moins un groupe.
create or replace function private.partage_un_groupe(autre uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membres a join public.membres b using (groupe_id)
                 where a.utilisateur_id = auth.uid() and b.utilisateur_id = autre)
$$;

create or replace function private.noter(g uuid, quoi text, d jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.journal (groupe_id, acteur, action, details) values (g, auth.uid(), quoi, d)
$$;

-- Seule exception : la suppression en cascade d'un groupe entier.
create or replace function private.journal_immuable() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;
  raise exception 'Le registre ne peut pas être modifié';
end $$;

create trigger journal_immuable before update or delete on public.journal
  for each row execute function private.journal_immuable();

create or replace function private.exiger_connexion() returns uuid
language plpgsql stable as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise' using errcode = '28000'; end if;
  return auth.uid();
end $$;

-- Profil créé à l'inscription.
create or replace function private.nouveau_profil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profils (id, nom)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1), ''))
  on conflict do nothing;
  return new;
end $$;

create trigger zunga_nouveau_profil after insert on auth.users
  for each row execute function private.nouveau_profil();

-- ───────────── Fonctions appelées par l'appli ─────────────

create or replace function public.creer_groupe(
  p_nom text, p_montant integer, p_devise text, p_frequence text, p_debut date, p_taille smallint
) returns uuid language plpgsql security definer set search_path = '' as $$
declare moi uuid := private.exiger_connexion(); g uuid;
begin
  if p_debut < current_date then raise exception 'La date de début est déjà passée'; end if;
  insert into public.groupes (nom, montant, devise, frequence, debut, taille, cree_par)
  values (trim(p_nom), p_montant, p_devise, p_frequence, p_debut, p_taille, moi)
  returning id into g;
  insert into public.membres (groupe_id, utilisateur_id, role) values (g, moi, 'responsable');
  perform private.noter(g, 'groupe_cree', jsonb_build_object('nom', trim(p_nom), 'montant', p_montant, 'devise', p_devise));
  return g;
end $$;

-- Ce qu'on voit d'un groupe avant d'y entrer (page d'invitation).
create or replace function public.apercu_invitation(p_code text)
returns table (id uuid, nom text, montant integer, devise text, frequence text, debut date,
               taille smallint, inscrits bigint, statut text, responsable text, deja_membre boolean)
language sql stable security definer set search_path = '' as $$
  select g.id, g.nom, g.montant, g.devise, g.frequence, g.debut, g.taille,
         (select count(*) from public.membres m where m.groupe_id = g.id),
         g.statut,
         (select p.nom from public.membres m join public.profils p on p.id = m.utilisateur_id
           where m.groupe_id = g.id and m.role = 'responsable' limit 1),
         exists (select 1 from public.membres m where m.groupe_id = g.id and m.utilisateur_id = auth.uid())
  from public.groupes g where g.code = upper(trim(p_code))
$$;

create or replace function public.rejoindre_groupe(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare moi uuid := private.exiger_connexion(); g public.groupes;
begin
  select * into g from public.groupes where code = upper(trim(p_code)) for update;
  if not found then raise exception 'Code d''invitation inconnu'; end if;
  if exists (select 1 from public.membres where groupe_id = g.id and utilisateur_id = moi) then return g.id; end if;
  if g.statut <> 'ouvert' then raise exception 'Ce groupe a déjà commencé'; end if;
  if (select count(*) from public.membres where groupe_id = g.id) >= g.taille then
    raise exception 'Ce groupe est complet';
  end if;
  insert into public.membres (groupe_id, utilisateur_id) values (g.id, moi);
  perform private.noter(g.id, 'membre_entre');
  return g.id;
end $$;

create or replace function public.quitter_groupe(p_groupe uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare moi uuid := private.exiger_connexion();
begin
  if (select statut from public.groupes where id = p_groupe) is distinct from 'ouvert' then
    raise exception 'On ne peut plus quitter un groupe qui a commencé';
  end if;
  if private.est_responsable(p_groupe) then
    raise exception 'Le responsable ne peut pas quitter son groupe';
  end if;
  delete from public.membres where groupe_id = p_groupe and utilisateur_id = moi;
  if found then perform private.noter(p_groupe, 'membre_parti'); end if;
end $$;

-- Lance la tontine : fixe l'ordre de passage (tirage au sort ou ordre donné)
-- et crée tous les tours avec leur échéance.
create or replace function public.demarrer_groupe(p_groupe uuid, p_ordre uuid[] default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g public.groupes; n int; pas interval; i int; tirage boolean := p_ordre is null; d date;
begin
  perform private.exiger_connexion();
  select * into g from public.groupes where id = p_groupe for update;
  if not found or not private.est_responsable(p_groupe) then
    raise exception 'Seul le responsable peut démarrer le groupe';
  end if;
  if g.statut <> 'ouvert' then raise exception 'Le groupe a déjà commencé'; end if;
  select count(*) into n from public.membres where groupe_id = p_groupe;
  if n < 2 then raise exception 'Il faut au moins deux membres'; end if;

  if tirage then
    select array_agg(utilisateur_id order by random()) into p_ordre
    from public.membres where groupe_id = p_groupe;
  elsif cardinality(p_ordre) <> n
     or (select count(distinct x) from unnest(p_ordre) x) <> n
     or exists (select 1 from unnest(p_ordre) x
                where not exists (select 1 from public.membres where groupe_id = p_groupe and utilisateur_id = x)) then
    raise exception 'L''ordre doit contenir chaque membre une seule fois';
  end if;

  pas := case g.frequence when 'hebdo' then interval '7 days'
                          when 'quinzaine' then interval '14 days'
                          else interval '1 month' end;

  d := greatest(g.debut, current_date);
  for i in 1..n loop
    update public.membres set position = i where groupe_id = p_groupe and utilisateur_id = p_ordre[i];
    insert into public.tours (groupe_id, numero, beneficiaire, echeance)
    values (p_groupe, i, p_ordre[i], (d + pas * (i - 1))::date);
  end loop;

  update public.groupes set statut = 'en_cours', taille = n, debut = d where id = p_groupe;
  perform private.noter(p_groupe, 'groupe_demarre',
    jsonb_build_object('tirage', tirage, 'ordre', to_jsonb(p_ordre)));
end $$;

create or replace function public.declarer_cotisation(p_tour uuid, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare moi uuid := private.exiger_connexion(); t public.tours; c public.cotisations;
begin
  select * into t from public.tours where id = p_tour;
  if not found or not private.est_membre(t.groupe_id) then raise exception 'Tour introuvable'; end if;
  if t.beneficiaire = moi then raise exception 'Le bénéficiaire ne cotise pas pour son propre tour'; end if;

  select * into c from public.cotisations where tour_id = p_tour and membre = moi for update;
  if found and c.statut = 'confirmee' then raise exception 'Cette cotisation est déjà confirmée'; end if;

  insert into public.cotisations (tour_id, membre, note)
  values (p_tour, moi, nullif(trim(p_note), ''))
  on conflict (tour_id, membre) do update
    set statut = 'declaree', note = excluded.note, declaree_le = now(), traitee_le = null, traitee_par = null
  returning * into c;

  perform private.noter(t.groupe_id, 'cotisation_declaree', jsonb_build_object('tour', t.numero));
  return c.id;
end $$;

-- Le responsable ou le bénéficiaire du tour confirme (ou refuse) un paiement.
create or replace function public.traiter_cotisation(p_cotisation uuid, p_accepte boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare moi uuid := private.exiger_connexion(); c public.cotisations; t public.tours; reste int;
begin
  select * into c from public.cotisations where id = p_cotisation for update;
  if not found then raise exception 'Cotisation introuvable'; end if;
  select * into t from public.tours where id = c.tour_id;
  if not (private.est_responsable(t.groupe_id) or t.beneficiaire = moi) then
    raise exception 'Seuls le responsable et le bénéficiaire du tour peuvent confirmer';
  end if;
  if c.membre = moi then raise exception 'On ne confirme pas sa propre cotisation'; end if;
  if c.statut <> 'declaree' then raise exception 'Cette cotisation a déjà été traitée'; end if;

  update public.cotisations
     set statut = case when p_accepte then 'confirmee' else 'refusee' end,
         traitee_le = now(), traitee_par = moi
   where id = p_cotisation;

  perform private.noter(t.groupe_id, case when p_accepte then 'cotisation_confirmee' else 'cotisation_refusee' end,
    jsonb_build_object('tour', t.numero, 'membre', c.membre));

  -- Dernier tour entièrement payé : la tontine est terminée.
  select count(*) into reste
  from public.tours tt join public.membres m on m.groupe_id = tt.groupe_id and m.utilisateur_id <> tt.beneficiaire
  where tt.groupe_id = t.groupe_id
    and not exists (select 1 from public.cotisations cc
                    where cc.tour_id = tt.id and cc.membre = m.utilisateur_id and cc.statut = 'confirmee');
  if reste = 0 then
    update public.groupes set statut = 'termine' where id = t.groupe_id;
    perform private.noter(t.groupe_id, 'groupe_termine');
  end if;
end $$;

-- ───────────── Vues ─────────────

-- État de chaque tour : combien de cotisations attendues, déclarées, confirmées.
create or replace view public.tours_etat with (security_invoker = true) as
select t.id, t.groupe_id, t.numero, t.beneficiaire, t.echeance,
       g.montant, g.devise,
       (g.taille - 1)::int as attendues,
       count(c.id) filter (where c.statut = 'declaree')::int as declarees,
       count(c.id) filter (where c.statut = 'confirmee')::int as confirmees,
       (g.montant * count(c.id) filter (where c.statut = 'confirmee'))::bigint as recu,
       (g.montant::bigint * (g.taille - 1)) as pot
from public.tours t
join public.groupes g on g.id = t.groupe_id
left join public.cotisations c on c.tour_id = t.id
group by t.id, g.id;

-- Fiabilité : cotisations confirmées et payées à temps (déclarées au plus tard le jour de l'échéance).
create or replace function public.fiabilite(p_utilisateur uuid)
returns table (confirmees bigint, a_temps bigint, en_retard bigint)
language sql stable security definer set search_path = '' as $$
  with permis as (select p_utilisateur = auth.uid() or private.partage_un_groupe(p_utilisateur) as ok)
  select count(*) filter (where c.statut = 'confirmee'),
         count(*) filter (where c.statut = 'confirmee' and c.declaree_le::date <= t.echeance),
         (select count(*) from public.tours tt
            join public.membres m on m.groupe_id = tt.groupe_id and m.utilisateur_id = p_utilisateur
           where (select ok from permis)
             and tt.beneficiaire <> p_utilisateur and tt.echeance < current_date
             and not exists (select 1 from public.cotisations x
                             where x.tour_id = tt.id and x.membre = p_utilisateur and x.statut = 'confirmee'))
  from public.cotisations c join public.tours t on t.id = c.tour_id
  where c.membre = p_utilisateur and (select ok from permis)
$$;

-- ───────────── Droits ─────────────

alter table public.profils enable row level security;
alter table public.groupes enable row level security;
alter table public.membres enable row level security;
alter table public.tours enable row level security;
alter table public.cotisations enable row level security;
alter table public.journal enable row level security;

create policy "voir son profil et ceux de ses groupes" on public.profils for select to authenticated
  using (id = auth.uid() or private.partage_un_groupe(id));
create policy "modifier son profil" on public.profils for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "membres" on public.groupes for select to authenticated using (private.est_membre(id));
create policy "membres" on public.membres for select to authenticated using (private.est_membre(groupe_id));
create policy "membres" on public.tours for select to authenticated using (private.est_membre(groupe_id));
create policy "membres" on public.cotisations for select to authenticated
  using (exists (select 1 from public.tours t where t.id = tour_id and private.est_membre(t.groupe_id)));
create policy "membres" on public.journal for select to authenticated using (private.est_membre(groupe_id));

revoke all on all tables in schema public from anon, authenticated;
grant select on public.profils, public.groupes, public.membres, public.tours, public.cotisations,
                public.journal, public.tours_etat to authenticated;
grant update (nom, telephone) on public.profils to authenticated;

revoke all on all functions in schema public from public, anon;
grant execute on function public.creer_groupe, public.apercu_invitation, public.rejoindre_groupe,
  public.quitter_groupe, public.demarrer_groupe, public.declarer_cotisation, public.traiter_cotisation,
  public.fiabilite to authenticated;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
-- Utilisées par les politiques ci-dessus (le schéma private n'est pas exposé par l'API).
grant execute on function private.est_membre, private.est_responsable, private.partage_un_groupe to authenticated;
