// Remplit un projet Supabase avec une démo (comptes fictifs, trois tontines),
// en passant par les mêmes fonctions que l'appli.
//   SUPABASE_URL=… SUPABASE_ANON_KEY=… SUPABASE_SERVICE_ROLE_KEY=… DEMO_MOT_DE_PASSE=… node scripts/demo.mjs
// Affiche ensuite la requête SQL qui recule les échéances (pour avoir un passé).
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL: url, SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service, DEMO_MOT_DE_PASSE: mdp } = process.env;
if (!url || !anon || !service || !mdp) throw new Error('Variables manquantes (voir en haut du fichier)');

const admin = createClient(url, service, { auth: { persistSession: false } });
const NOMS = ['Amani Kahindo', 'Baraka Mumbere', 'Chance Furaha', 'Dina Kavira', 'Espoir Bahati', 'Neema Sifa', 'Jonas Paluku'];
const TEL = ['+243 81 234 5678', '+243 97 555 0102', '+243 82 777 3344', '+243 99 120 4455', '+243 85 610 2233', '+243 89 400 1212', '+243 81 909 7788'];

async function compte(nom, i) {
  const email = `${nom.split(' ')[0].toLowerCase()}@demo.zunga.example`;
  const { data: liste } = await admin.auth.admin.listUsers({ perPage: 200 });
  let u = liste.users.find((x) => x.email === email);
  if (!u) {
    const r = await admin.auth.admin.createUser({ email, password: mdp, email_confirm: true, user_metadata: { full_name: nom } });
    if (r.error) throw r.error;
    u = r.data.user;
  }
  const c = createClient(url, anon, { auth: { persistSession: false } });
  const s = await c.auth.signInWithPassword({ email, password: mdp });
  if (s.error) throw s.error;
  await c.from('profils').update({ nom, telephone: TEL[i] }).eq('id', u.id);
  return { id: u.id, c, nom };
}

const ok = async (p) => {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data;
};

const gens = [];
for (const [i, n] of NOMS.entries()) gens.push(await compte(n, i));
const [amani, baraka, chance, dina, espoir, neema, jonas] = gens;
const auj = new Date().toISOString().slice(0, 10);

async function groupe(resp, nom, montant, devise, frequence, membres, taille = membres.length + 1) {
  const id = await ok(resp.c.rpc('creer_groupe', { p_nom: nom, p_montant: montant, p_devise: devise, p_frequence: frequence, p_debut: auj, p_taille: taille }));
  const { code } = await ok(resp.c.from('groupes').select('code').eq('id', id).single());
  for (const m of membres) await ok(m.c.rpc('rejoindre_groupe', { p_code: code }));
  return id;
}

async function payer(tour, qui, confirmeur, note) {
  const cid = await ok(qui.c.rpc('declarer_cotisation', { p_tour: tour, p_note: note ?? null }));
  if (confirmeur) await ok(confirmeur.c.rpc('traiter_cotisation', { p_cotisation: cid, p_accepte: true }));
}

// 1. Tontine en cours : tours 1 et 2 payés, tour 3 = Amani reçoit.
const g1 = await groupe(amani, 'Les mamans du marché Virunga', 20, 'USD', 'hebdo', [baraka, chance, dina, espoir, neema]);
const ordre = [baraka, chance, amani, dina, espoir, neema];
await ok(amani.c.rpc('demarrer_groupe', { p_groupe: g1, p_ordre: ordre.map((x) => x.id) }));
const tours = await ok(amani.c.from('tours').select('id, numero, beneficiaire').eq('groupe_id', g1).order('numero'));
for (const t of tours.slice(0, 2)) {
  const benef = gens.find((x) => x.id === t.beneficiaire);
  for (const p of ordre.filter((x) => x.id !== t.beneficiaire)) await payer(t.id, p, benef, 'M-Pesa');
}
await payer(tours[2].id, baraka, amani, 'M-Pesa réf. 8F2K9');
await payer(tours[2].id, chance, amani, 'Airtel Money');
await payer(tours[2].id, espoir, amani);
await payer(tours[2].id, dina, null, 'Orange Money 14h32');

// 2. Tontine où Amani doit payer.
const g2 = await groupe(jonas, 'Collègues de l’ISP Goma', 50000, 'CDF', 'quinzaine', [amani, baraka, neema]);
await ok(jonas.c.rpc('demarrer_groupe', { p_groupe: g2, p_ordre: [jonas.id, neema.id, amani.id, baraka.id] }));
const t2 = await ok(jonas.c.from('tours').select('id').eq('groupe_id', g2).eq('numero', 1).single());
await payer(t2.id, baraka, jonas);
await payer(t2.id, neema, jonas);

// 3. Tontine qui attend encore des membres.
await groupe(amani, 'Projet moto Katindo', 100, 'USD', 'mensuel', [chance, jonas], 8);

console.log(`Démo prête. Recule le passé avec :
update public.tours set echeance = echeance - 14 where groupe_id = '${g1}';
update public.tours set echeance = echeance - 16 where groupe_id = '${g2}';`);
