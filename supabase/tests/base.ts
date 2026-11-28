// Banc d'essai : une vraie base Postgres (PGlite, en mémoire) avec un faux
// schéma « auth » qui imite Supabase. Aucun serveur ni Docker nécessaire.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const AUTH = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  -- Imitation de pg_net : les envois sont notés au lieu de partir.
  create schema net;
  create table net.envois (id serial primary key, url text, body jsonb, headers jsonb);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}',
    headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint
  language sql as $$ insert into net.envois (url, body, headers) values (url, body, headers) returning id $$;
  grant execute on function auth.uid() to anon, authenticated;
`;

export type Base = Awaited<ReturnType<typeof nouvelleBase>>;

let modele: PGlite | undefined;

/** Base neuve pour chaque test : les migrations ne tournent qu'une fois, puis la base est copiée. */
export async function nouvelleBase() {
  if (!modele) {
    modele = await PGlite.create();
    await modele.exec(AUTH);
    const dossier = join(import.meta.dirname, '..', 'migrations');
    for (const f of readdirSync(dossier).sort()) await modele.exec(readFileSync(join(dossier, f), 'utf8'));
  }
  const db = await modele.clone();

  let n = 0;
  /** Crée un utilisateur (déclenche la création de son profil). */
  async function utilisateur(nom: string) {
    const id = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`,
      [id, `${nom.toLowerCase()}@exemple.cd`, { full_name: nom }]);
    return id;
  }

  /** Exécute une requête en tant qu'utilisateur connecté (ou anonyme si null), comme via l'API. */
  async function en<T = Record<string, unknown>>(qui: string | null, sql: string, params: unknown[] = []) {
    return db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [qui ?? '']);
      await tx.exec(`set local role ${qui ? 'authenticated' : 'anon'}`);
      return (await tx.query<T>(sql, params)).rows;
    });
  }

  /** Fait avancer l'horloge : décale toutes les échéances (pour tester les retards). */
  async function decaler(jours: number) {
    await db.query(`update public.tours set echeance = echeance - $1::int`, [jours]);
  }

  /** Active l'envoi push (adresse factice) et inscrit un appareil pour chaque utilisateur donné. */
  async function activerPush(...qui: string[]) {
    await db.exec(`insert into private.reglages values ('push_url', 'https://exemple.test/push'), ('push_secret', 's3cret')`);
    for (const u of qui)
      await db.query(`insert into public.appareils_push (endpoint, utilisateur, p256dh, auth) values ($1, $2, 'k', 'a')`,
        [`https://push.exemple.test/${u}`, u]);
  }

  /** Envois push demandés depuis le dernier appel (puis vide la liste). */
  async function envois() {
    const r = await db.query<{ body: { destinataires: string[]; titre: string; texte: string; lien: string } }>(
      `delete from net.envois returning body`);
    return r.rows.map((x) => x.body);
  }

  return { db, utilisateur, en, decaler, activerPush, envois };
}
