import { beforeEach, describe, expect, it } from 'vitest';
import { nouvelleBase, type Base } from './base';

let b: Base;
let amani: string, baraka: string, chance: string, dina: string;

beforeEach(async () => {
  b = await nouvelleBase();
  const ids = await Promise.all(['Amani', 'Baraka', 'Chance', 'Dina'].map((n) => b.utilisateur(n)));
  [amani, baraka, chance, dina] = ids as [string, string, string, string];
});

async function creer(qui: string, taille = 3, frequence = 'hebdo') {
  const [r] = await b.en<{ id: string }>(qui,
    `select public.creer_groupe('Tontine du marché', 20, 'USD', $1, current_date, $2::smallint) as id`, [frequence, taille]);
  return r!.id;
}
const code = async (g: string) => (await b.db.query<{ code: string }>(`select code from groupes where id = $1`, [g])).rows[0]!.code;
const rejoindre = async (qui: string, g: string) => b.en(qui, `select public.rejoindre_groupe($1)`, [await code(g)]);
const tours = async (qui: string, g: string) =>
  b.en<{ id: string; numero: number; beneficiaire: string; echeance: string }>(qui,
    `select id, numero, beneficiaire, echeance::text from tours where groupe_id = $1 order by numero`, [g]);

/** Groupe de 3 démarré dans l'ordre Amani, Baraka, Chance. */
async function groupeDemarre() {
  const g = await creer(amani);
  await rejoindre(baraka, g);
  await rejoindre(chance, g);
  await b.en(amani, `select public.demarrer_groupe($1, $2::uuid[])`, [g, [amani, baraka, chance]]);
  return { g, t: await tours(amani, g) };
}

describe('profils', () => {
  it("crée un profil à l'inscription avec le nom donné", async () => {
    const [p] = await b.en<{ nom: string }>(amani, `select nom from profils where id = $1`, [amani]);
    expect(p!.nom).toBe('Amani');
  });

  it("ne montre pas le profil d'un inconnu", async () => {
    expect(await b.en(amani, `select * from profils where id = $1`, [baraka])).toHaveLength(0);
  });

  it('montre le profil des membres de ses groupes', async () => {
    const g = await creer(amani);
    await rejoindre(baraka, g);
    expect(await b.en(amani, `select * from profils where id = $1`, [baraka])).toHaveLength(1);
  });

  it('permet de changer son nom mais pas celui des autres', async () => {
    await b.en(amani, `update profils set nom = 'Mama Amani' where id = $1`, [amani]);
    await b.en(amani, `update profils set nom = 'Piraté' where id = $1`, [baraka]);
    const noms = (await b.db.query<{ nom: string }>(`select nom from profils order by nom`)).rows.map((r) => r.nom);
    expect(noms).toContain('Mama Amani');
    expect(noms).not.toContain('Piraté');
  });
});

describe('création et invitation', () => {
  it('le créateur devient responsable et le registre le note', async () => {
    const g = await creer(amani);
    const [m] = await b.en<{ role: string }>(amani, `select role from membres where groupe_id = $1`, [g]);
    expect(m!.role).toBe('responsable');
    const j = await b.en<{ action: string }>(amani, `select action from journal where groupe_id = $1`, [g]);
    expect(j.map((x) => x.action)).toEqual(['groupe_cree']);
  });

  it('refuse un anonyme', async () => {
    await expect(b.en(null, `select public.creer_groupe('X', 5, 'USD', 'hebdo', current_date, 3::smallint)`)).rejects.toThrow();
  });

  it('refuse une date de début passée et un montant nul', async () => {
    await expect(b.en(amani, `select public.creer_groupe('X', 5, 'USD', 'hebdo', current_date - 1, 3::smallint)`)).rejects.toThrow(/passée/);
    await expect(b.en(amani, `select public.creer_groupe('X', 0, 'USD', 'hebdo', current_date, 3::smallint)`)).rejects.toThrow();
  });

  it("donne un code d'invitation lisible de 8 caractères", async () => {
    expect(await code(await creer(amani))).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
  });

  it("montre l'aperçu de l'invitation à quelqu'un qui n'est pas encore membre", async () => {
    const g = await creer(amani);
    const [a] = await b.en<{ nom: string; inscrits: number; responsable: string; deja_membre: boolean }>(baraka,
      `select * from public.apercu_invitation($1)`, [(await code(g)).toLowerCase()]);
    expect(a).toMatchObject({ nom: 'Tontine du marché', responsable: 'Amani', deja_membre: false });
    expect(Number(a!.inscrits)).toBe(1);
  });

  it('cache le groupe à ceux qui ne sont pas membres', async () => {
    const g = await creer(amani);
    expect(await b.en(baraka, `select * from groupes where id = $1`, [g])).toHaveLength(0);
    expect(await b.en(baraka, `select * from journal where groupe_id = $1`, [g])).toHaveLength(0);
  });

  it('refuse un code inconnu et un groupe complet', async () => {
    await expect(b.en(baraka, `select public.rejoindre_groupe('ZZZZZZZZ')`)).rejects.toThrow(/inconnu/);
    const g = await creer(amani, 2);
    await rejoindre(baraka, g);
    await expect(rejoindre(chance, g)).rejects.toThrow(/complet/);
  });

  it('rejoindre deux fois ne crée pas de doublon', async () => {
    const g = await creer(amani);
    await rejoindre(baraka, g);
    await rejoindre(baraka, g);
    expect(await b.en(amani, `select * from membres where groupe_id = $1`, [g])).toHaveLength(2);
  });

  it("un membre peut quitter avant le début, pas le responsable", async () => {
    const g = await creer(amani);
    await rejoindre(baraka, g);
    await b.en(baraka, `select public.quitter_groupe($1)`, [g]);
    expect(await b.en(amani, `select * from membres where groupe_id = $1`, [g])).toHaveLength(1);
    await expect(b.en(amani, `select public.quitter_groupe($1)`, [g])).rejects.toThrow(/responsable/);
  });

  it("personne ne peut écrire directement dans les tables", async () => {
    const g = await creer(amani);
    await expect(b.en(baraka, `insert into membres (groupe_id, utilisateur_id) values ($1, $2)`, [g, baraka])).rejects.toThrow();
    await expect(b.en(amani, `update groupes set montant = 1 where id = $1`, [g])).rejects.toThrow();
  });
});

describe('démarrage', () => {
  it("seul le responsable démarre, et pas seul", async () => {
    const g = await creer(amani);
    await expect(b.en(amani, `select public.demarrer_groupe($1)`, [g])).rejects.toThrow(/deux membres/);
    await rejoindre(baraka, g);
    await expect(b.en(baraka, `select public.demarrer_groupe($1)`, [g])).rejects.toThrow(/responsable/);
  });

  it("crée un tour par membre avec des échéances espacées d'une semaine", async () => {
    const { g, t } = await groupeDemarre();
    expect(t.map((x) => x.beneficiaire)).toEqual([amani, baraka, chance]);
    const jours = t.map((x) => new Date(x.echeance).getTime() / 864e5);
    expect(jours[1]! - jours[0]!).toBe(7);
    expect(jours[2]! - jours[1]!).toBe(7);
    const [grp] = await b.en<{ statut: string }>(amani, `select statut from groupes where id = $1`, [g]);
    expect(grp!.statut).toBe('en_cours');
  });

  it('le tirage au sort donne une position unique à chacun', async () => {
    const g = await creer(amani, 4);
    for (const u of [baraka, chance, dina]) await rejoindre(u, g);
    await b.en(amani, `select public.demarrer_groupe($1)`, [g]);
    const pos = await b.en<{ position: number }>(amani, `select position from membres where groupe_id = $1 order by position`, [g]);
    expect(pos.map((p) => p.position)).toEqual([1, 2, 3, 4]);
    const [j] = await b.en<{ details: { tirage: boolean } }>(amani,
      `select details from journal where groupe_id = $1 and action = 'groupe_demarre'`, [g]);
    expect(j!.details.tirage).toBe(true);
  });

  it("refuse un ordre incomplet ou avec un étranger", async () => {
    const g = await creer(amani);
    await rejoindre(baraka, g);
    await expect(b.en(amani, `select public.demarrer_groupe($1, $2::uuid[])`, [g, [amani]])).rejects.toThrow(/ordre/);
    await expect(b.en(amani, `select public.demarrer_groupe($1, $2::uuid[])`, [g, [amani, dina]])).rejects.toThrow(/ordre/);
    await expect(b.en(amani, `select public.demarrer_groupe($1, $2::uuid[])`, [g, [amani, amani]])).rejects.toThrow(/ordre/);
  });

  it("le groupe s'ajuste au nombre réel de membres et ferme les inscriptions", async () => {
    const g = await creer(amani, 5);
    await rejoindre(baraka, g);
    await b.en(amani, `select public.demarrer_groupe($1)`, [g]);
    const [grp] = await b.en<{ taille: number }>(amani, `select taille from groupes where id = $1`, [g]);
    expect(grp!.taille).toBe(2);
    await expect(rejoindre(chance, g)).rejects.toThrow(/commencé/);
    await expect(b.en(baraka, `select public.quitter_groupe($1)`, [g])).rejects.toThrow(/commencé/);
  });

  it('un groupe mensuel avance de mois en mois', async () => {
    const g = await creer(amani, 2, 'mensuel');
    await rejoindre(baraka, g);
    await b.en(amani, `select public.demarrer_groupe($1)`, [g]);
    const [x] = await b.en<{ ecart: number }>(amani,
      `select (max(echeance) - (min(echeance) + interval '1 month')::date) as ecart from tours where groupe_id = $1`, [g]);
    expect(x!.ecart).toBe(0);
  });
});

describe('cotisations', () => {
  it('déclarer puis confirmer met à jour le tour', async () => {
    const { g, t } = await groupeDemarre();
    const [c] = await b.en<{ id: string }>(baraka, `select public.declarer_cotisation($1, 'M-Pesa 0812') as id`, [t[0]!.id]);
    let [e] = await b.en<{ declarees: number; confirmees: number; pot: string }>(amani, `select * from tours_etat where id = $1`, [t[0]!.id]);
    expect(e).toMatchObject({ declarees: 1, confirmees: 0 });
    expect(Number(e!.pot)).toBe(40);
    await b.en(amani, `select public.traiter_cotisation($1, true)`, [c!.id]);
    [e] = await b.en(amani, `select * from tours_etat where id = $1`, [t[0]!.id]);
    expect(e).toMatchObject({ declarees: 0, confirmees: 1 });
    const j = await b.en<{ action: string }>(chance, `select action from journal where groupe_id = $1 order by id`, [g]);
    expect(j.map((x) => x.action).slice(-2)).toEqual(['cotisation_declaree', 'cotisation_confirmee']);
  });

  it('le bénéficiaire ne cotise pas pour lui-même', async () => {
    const { t } = await groupeDemarre();
    await expect(b.en(amani, `select public.declarer_cotisation($1)`, [t[0]!.id])).rejects.toThrow(/bénéficiaire/);
  });

  it("un étranger ne voit ni ne déclare rien", async () => {
    const { t } = await groupeDemarre();
    await expect(b.en(dina, `select public.declarer_cotisation($1)`, [t[0]!.id])).rejects.toThrow(/introuvable/);
    expect(await b.en(dina, `select * from tours_etat`)).toHaveLength(0);
  });

  it('le bénéficiaire du tour peut confirmer, un simple membre non', async () => {
    const { t } = await groupeDemarre();
    // Tour 2 : Baraka reçoit. Chance paie.
    const [c] = await b.en<{ id: string }>(chance, `select public.declarer_cotisation($1) as id`, [t[1]!.id]);
    await expect(b.en(chance, `select public.traiter_cotisation($1, true)`, [c!.id])).rejects.toThrow();
    await b.en(baraka, `select public.traiter_cotisation($1, true)`, [c!.id]);
    const [x] = await b.en<{ statut: string; traitee_par: string }>(amani, `select statut, traitee_par from cotisations where id = $1`, [c!.id]);
    expect(x).toEqual({ statut: 'confirmee', traitee_par: baraka });
  });

  it('on ne confirme pas sa propre cotisation, même responsable', async () => {
    const { t } = await groupeDemarre();
    // Tour 2 : Amani (responsable) paie Baraka.
    const [c] = await b.en<{ id: string }>(amani, `select public.declarer_cotisation($1) as id`, [t[1]!.id]);
    await expect(b.en(amani, `select public.traiter_cotisation($1, true)`, [c!.id])).rejects.toThrow(/propre/);
  });

  it('une cotisation refusée peut être redéclarée, une confirmée non', async () => {
    const { t } = await groupeDemarre();
    const [c] = await b.en<{ id: string }>(baraka, `select public.declarer_cotisation($1) as id`, [t[0]!.id]);
    await b.en(amani, `select public.traiter_cotisation($1, false)`, [c!.id]);
    await expect(b.en(amani, `select public.traiter_cotisation($1, true)`, [c!.id])).rejects.toThrow(/déjà/);
    await b.en(baraka, `select public.declarer_cotisation($1, 'Renvoyé')`, [t[0]!.id]);
    await b.en(amani, `select public.traiter_cotisation($1, true)`, [c!.id]);
    await expect(b.en(baraka, `select public.declarer_cotisation($1)`, [t[0]!.id])).rejects.toThrow(/confirmée/);
  });

  it('la tontine se termine quand tous les tours sont payés', async () => {
    const { g, t } = await groupeDemarre();
    const payeurs = [[baraka, chance], [amani, chance], [amani, baraka]];
    for (const [i, tour] of t.entries()) {
      for (const p of payeurs[i]!) {
        const [c] = await b.en<{ id: string }>(p, `select public.declarer_cotisation($1) as id`, [tour.id]);
        await b.en(tour.beneficiaire, `select public.traiter_cotisation($1, true)`, [c!.id]);
      }
    }
    const [grp] = await b.en<{ statut: string }>(amani, `select statut from groupes where id = $1`, [g]);
    expect(grp!.statut).toBe('termine');
  });
});

describe('registre et fiabilité', () => {
  it('le registre ne peut être ni modifié ni effacé, même par le propriétaire de la base', async () => {
    const g = await creer(amani);
    await expect(b.db.query(`update journal set action = 'x' where groupe_id = $1`, [g])).rejects.toThrow(/registre/);
    await expect(b.db.query(`delete from journal where groupe_id = $1`, [g])).rejects.toThrow(/registre/);
  });

  it('supprimer un groupe entier emporte son registre', async () => {
    const g = await creer(amani);
    await b.db.query(`delete from groupes where id = $1`, [g]);
    expect((await b.db.query(`select * from journal`)).rows).toHaveLength(0);
  });

  it('compte les paiements à temps et les retards', async () => {
    const { t } = await groupeDemarre();
    const [c] = await b.en<{ id: string }>(baraka, `select public.declarer_cotisation($1) as id`, [t[0]!.id]);
    await b.en(amani, `select public.traiter_cotisation($1, true)`, [c!.id]);
    await b.decaler(30); // Toutes les échéances sont passées.
    const [f] = await b.en<{ confirmees: string; a_temps: string; en_retard: string }>(amani, `select * from public.fiabilite($1)`, [baraka]);
    // Baraka : tour 1 payé (déclaré avant l'échéance décalée ? non : déclaré aujourd'hui, échéance il y a 30 jours).
    expect(Number(f!.confirmees)).toBe(1);
    expect(Number(f!.a_temps)).toBe(0);
    expect(Number(f!.en_retard)).toBe(1); // Tour 3 (Chance) jamais payé.
  });

  it("la fiabilité d'un inconnu reste cachée", async () => {
    await groupeDemarre();
    const [f] = await b.en<{ confirmees: string }>(dina, `select * from public.fiabilite($1)`, [baraka]);
    expect(Number(f!.confirmees)).toBe(0);
  });
});
