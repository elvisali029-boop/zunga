// Types de la base et règles de calcul partagées par les pages (testées dans zunga.test.ts).

export type Frequence = 'hebdo' | 'quinzaine' | 'mensuel';
export type Devise = 'USD' | 'CDF';

export interface Groupe {
  id: string;
  nom: string;
  montant: number;
  devise: Devise;
  frequence: Frequence;
  debut: string;
  taille: number;
  statut: 'ouvert' | 'en_cours' | 'termine';
  code: string;
  cree_par: string;
}

export interface Membre {
  groupe_id: string;
  utilisateur_id: string;
  role: 'responsable' | 'membre';
  position: number | null;
}

export interface Profil {
  id: string;
  nom: string;
  telephone: string | null;
  langue: Langue;
}

export type Langue = 'fr' | 'sw' | 'ln';
export const LANGUES: Record<Langue, string> = { fr: 'Français', sw: 'Kiswahili', ln: 'Lingala' };

export interface TourEtat {
  id: string;
  groupe_id: string;
  numero: number;
  beneficiaire: string;
  echeance: string;
  montant: number;
  devise: Devise;
  attendues: number;
  declarees: number;
  confirmees: number;
  recu: number;
  pot: number;
}

export interface Cotisation {
  id: string;
  tour_id: string;
  membre: string;
  statut: 'declaree' | 'confirmee' | 'refusee';
  note: string | null;
  declaree_le: string;
}

export interface Ligne {
  id: number;
  acteur: string | null;
  action: string;
  details: Record<string, unknown>;
  le: string;
}

export const FREQUENCES: Record<Frequence, string> = {
  hebdo: 'Chaque semaine',
  quinzaine: 'Toutes les deux semaines',
  mensuel: 'Chaque mois',
};

export function argent(montant: number, devise: Devise) {
  return devise === 'USD'
    ? new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 }).format(montant)
    : `${new Intl.NumberFormat('fr-FR').format(montant)} FC`;
}

const JOUR = 864e5;
/** Date « AAAA-MM-JJ » vue comme un jour local (pas de décalage de fuseau). */
export const jourLocal = (iso: string) => {
  const [a, m, j] = iso.slice(0, 10).split('-').map(Number);
  return new Date(a!, m! - 1, j!);
};

export function dateCourte(iso: string) {
  return jourLocal(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

/** « aujourd'hui », « demain », « dans 3 jours », « il y a 2 jours ». */
export function relatif(iso: string, maintenant = new Date()) {
  const auj = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
  const d = Math.round((jourLocal(iso).getTime() - auj.getTime()) / JOUR);
  if (d === 0) return "aujourd'hui";
  if (d === 1) return 'demain';
  if (d === -1) return 'hier';
  return d > 0 ? `dans ${d} jours` : `il y a ${-d} jours`;
}

export const estPasse = (iso: string, maintenant = new Date()) =>
  jourLocal(iso).getTime() < new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate()).getTime();

/** Le tour en cours : le premier qui n'est pas entièrement payé. */
export function tourActuel(tours: TourEtat[]) {
  return [...tours].sort((a, b) => a.numero - b.numero).find((t) => t.confirmees < t.attendues);
}

export type MonEtat =
  | { type: 'beneficiaire' }
  | { type: 'a_payer'; enRetard: boolean }
  | { type: 'refusee' }
  | { type: 'en_attente' }
  | { type: 'paye' };

/** Ce que je dois faire pour un tour donné. */
export function monEtat(tour: TourEtat, moi: string, cotisations: Cotisation[], maintenant = new Date()): MonEtat {
  if (tour.beneficiaire === moi) return { type: 'beneficiaire' };
  const c = cotisations.find((x) => x.tour_id === tour.id && x.membre === moi);
  if (!c) return { type: 'a_payer', enRetard: estPasse(tour.echeance, maintenant) };
  if (c.statut === 'refusee') return { type: 'refusee' };
  return c.statut === 'declaree' ? { type: 'en_attente' } : { type: 'paye' };
}

export const initiales = (nom: string) =>
  nom.trim().split(/\s+/).slice(0, 2).map((m) => m[0]?.toUpperCase() ?? '').join('') || '?';

/** Couleur stable par personne, pour les pastilles. */
export function teinte(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 45% 42%)`;
}

const ACTIONS: Record<string, string> = {
  groupe_cree: 'a créé le groupe',
  membre_entre: 'a rejoint le groupe',
  membre_parti: 'a quitté le groupe',
  groupe_demarre: 'a lancé la tontine',
  cotisation_declaree: 'a déclaré sa cotisation',
  cotisation_confirmee: 'a confirmé une cotisation',
  cotisation_refusee: 'a refusé une cotisation',
  groupe_termine: 'Tontine terminée : tout le monde a reçu sa part',
};

export function phrase(l: Ligne, nom: (id: string) => string) {
  const qui = l.acteur ? nom(l.acteur) : '';
  const quoi = ACTIONS[l.action] ?? l.action;
  const d = l.details;
  if (l.action === 'groupe_demarre') return `${qui} ${quoi} (${d.tirage ? 'ordre tiré au sort' : 'ordre choisi'})`;
  if (l.action === 'cotisation_declaree') return `${qui} ${quoi} pour le tour ${d.tour}`;
  if (l.action === 'cotisation_confirmee' || l.action === 'cotisation_refusee')
    return `${qui} ${quoi.replace('une cotisation', `la cotisation de ${nom(String(d.membre))}`)} (tour ${d.tour})`;
  if (l.action === 'groupe_termine') return quoi;
  return `${qui} ${quoi}`;
}

/** Message d'erreur Postgres lisible (les fonctions renvoient des phrases en français). */
export function erreur(e: unknown) {
  const m = (e as { message?: string })?.message ?? String(e);
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Pas de connexion. Réessaie quand le réseau revient.';
  return m;
}
