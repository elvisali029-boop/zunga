import { beforeEach, describe, expect, it } from 'vitest';
import { nouvelleBase, type Base } from './base';

let b: Base;
let amani: string, baraka: string, chance: string;

beforeEach(async () => {
  b = await nouvelleBase();
  const ids = await Promise.all(['Amani', 'Baraka', 'Chance'].map((n) => b.utilisateur(n)));
  [amani, baraka, chance] = ids as [string, string, string];
});

/** Groupe de 3 démarré dans l'ordre Amani, Baraka, Chance ; renvoie le groupe et ses tours. */
async function groupeDemarre() {
  const [r] = await b.en<{ id: string }>(amani,
    `select public.creer_groupe('Mamans Virunga', 20, 'USD', 'hebdo', current_date, 3::smallint) as id`);
  const g = r!.id;
  const code = (await b.db.query<{ code: string }>(`select code from groupes where id = $1`, [g])).rows[0]!.code;
  await b.en(baraka, `select public.rejoindre_groupe($1)`, [code]);
  await b.en(chance, `select public.rejoindre_groupe($1)`, [code]);
  await b.en(amani, `select public.demarrer_groupe($1, $2::uuid[])`, [g, [amani, baraka, chance]]);
  const t = (await b.db.query<{ id: string }>(`select id from tours where groupe_id = $1 order by numero`, [g])).rows;
  return { g, t };
}

describe('notifications des événements', () => {
  it("n'envoie rien tant que le push n'est pas configuré", async () => {
    await groupeDemarre();
    expect(await b.envois()).toHaveLength(0);
  });

  it("n'écrit qu'aux personnes qui ont un appareil inscrit", async () => {
    await b.activerPush(baraka);
    await groupeDemarre();
    const e = await b.envois();
    expect(e.flatMap((x) => x.destinataires)).toEqual([baraka]);
  });

  it('prévient le responsable quand quelqu’un rejoint', async () => {
    await b.activerPush(amani, baraka);
    const [r] = await b.en<{ id: string }>(amani,
      `select public.creer_groupe('Mamans Virunga', 20, 'USD', 'hebdo', current_date, 3::smallint) as id`);
    const code = (await b.db.query<{ code: string }>(`select code from groupes where id = $1`, [r!.id])).rows[0]!.code;
    await b.envois();
    await b.en(baraka, `select public.rejoindre_groupe($1)`, [code]);
    expect(await b.envois()).toEqual([
      { destinataires: [amani], titre: 'Mamans Virunga', texte: 'Baraka a rejoint la tontine.', lien: `/groupe/${r!.id}` },
    ]);
  });

  it('au lancement, dit à chacun sa position', async () => {
    await b.activerPush(amani, baraka, chance);
    await groupeDemarre();
    const e = (await b.envois()).filter((x) => x.texte.startsWith("C'est parti"));
    const textes = Object.fromEntries(e.map((x) => [x.destinataires[0], x.texte]));
    expect(textes[amani]).toBe("C'est parti ! Tu passes en position 1 sur 3.");
    expect(textes[chance]).toBe("C'est parti ! Tu passes en position 3 sur 3.");
  });

  it('paiement déclaré → bénéficiaire et responsable ; confirmé → le payeur', async () => {
    await b.activerPush(amani, baraka, chance);
    const { t } = await groupeDemarre();
    await b.envois();
    // Tour 2 : Baraka reçoit, Chance paie ; Amani est responsable.
    const [c] = await b.en<{ id: string }>(chance, `select public.declarer_cotisation($1) as id`, [t[1]!.id]);
    const e = await b.envois();
    expect(e).toHaveLength(1);
    expect(e[0]!.destinataires.sort()).toEqual([amani, baraka].sort());
    expect(e[0]!.texte).toBe('Chance dit avoir payé (tour 2). Confirme quand tu as reçu.');

    await b.en(baraka, `select public.traiter_cotisation($1, true)`, [c!.id]);
    expect(await b.envois()).toEqual([expect.objectContaining({ destinataires: [chance], texte: 'Ton paiement du tour 2 est confirmé.' })]);
  });

  it('écrit dans la langue de chacun', async () => {
    await b.activerPush(amani, baraka, chance);
    await b.db.query(`update profils set langue = 'sw' where id = $1`, [baraka]);
    await b.db.query(`update profils set langue = 'ln' where id = $1`, [chance]);
    await groupeDemarre();
    const textes = Object.fromEntries((await b.envois()).filter((x) => x.destinataires.length === 1)
      .map((x) => [x.destinataires[0], x.texte]));
    expect(textes[baraka]).toBe('Tumeanza! Zamu yako ni ya 2 kati ya 3.');
    expect(textes[chance]).toBe('Tobandi! Ozali na esika ya 3 kati na 3.');
  });

  it('le secret et l’adresse partent avec chaque envoi', async () => {
    await b.activerPush(baraka);
    await groupeDemarre();
    const r = await b.db.query<{ url: string; headers: Record<string, string> }>(`select url, headers from net.envois`);
    expect(r.rows[0]).toMatchObject({ url: 'https://exemple.test/push', headers: { 'x-zunga-secret': 's3cret' } });
  });
});

describe('rappels quotidiens', () => {
  const rappels = async (jour = 'current_date') =>
    (await b.db.query<{ n: number }>(`select private.envoyer_rappels(${jour}) as n`)).rows[0]!.n;

  it("rappelle la veille à ceux qui n'ont pas payé, une seule fois", async () => {
    await b.activerPush(amani, baraka, chance);
    const { t } = await groupeDemarre();
    await b.en(baraka, `select public.declarer_cotisation($1)`, [t[0]!.id]);
    await b.envois();
    // Tour 1 (Amani reçoit) : échéance aujourd'hui. On se place la veille.
    expect(await rappels('current_date - 1')).toBe(1);
    expect(await b.envois()).toEqual([expect.objectContaining({ destinataires: [chance], texte: 'Demain : 20 $ à envoyer à Amani.' })]);
    expect(await rappels('current_date - 1')).toBe(0);
  });

  it('le jour J : rappel aux payeurs et « c’est ton tour » au bénéficiaire', async () => {
    await b.activerPush(amani, baraka, chance);
    await groupeDemarre();
    await b.envois();
    expect(await rappels()).toBe(3);
    const textes = Object.fromEntries((await b.envois()).map((x) => [x.destinataires[0], x.texte]));
    expect(textes[amani]).toBe("C'est ton tour aujourd'hui : tu reçois 40 $.");
    expect(textes[baraka]).toBe("Aujourd'hui : 20 $ à envoyer à Amani.");
  });

  it('le lendemain : signale le retard', async () => {
    await b.activerPush(amani, baraka, chance);
    await groupeDemarre();
    await b.envois();
    await rappels('current_date + 1');
    const e = (await b.envois()).filter((x) => x.texte.startsWith('En retard'));
    expect(e.flatMap((x) => x.destinataires).sort()).toEqual([baraka, chance].sort());
  });

  it('formate les francs congolais avec des espaces', async () => {
    expect((await b.db.query<{ t: string }>(`select private.argent(1250000, 'CDF') as t`)).rows[0]!.t).toBe('1 250 000 FC');
  });
});

describe('appareils', () => {
  it('chacun inscrit et retire son propre appareil', async () => {
    await b.en(amani, `select public.inscrire_appareil('https://push.exemple.test/a', 'k', 's')`);
    expect(await b.en(amani, `select * from appareils_push`)).toHaveLength(1);
    expect(await b.en(baraka, `select * from appareils_push`)).toHaveLength(0);
    await b.en(baraka, `select public.retirer_appareil('https://push.exemple.test/a')`);
    expect((await b.db.query(`select * from appareils_push`)).rows).toHaveLength(1);
    await b.en(amani, `select public.retirer_appareil('https://push.exemple.test/a')`);
    expect((await b.db.query(`select * from appareils_push`)).rows).toHaveLength(0);
  });

  it('un appareil partagé passe au dernier compte connecté', async () => {
    await b.en(amani, `select public.inscrire_appareil('https://push.exemple.test/a', 'k', 's')`);
    await b.en(baraka, `select public.inscrire_appareil('https://push.exemple.test/a', 'k', 's')`);
    const r = await b.db.query<{ utilisateur: string }>(`select utilisateur from appareils_push`);
    expect(r.rows.map((x) => x.utilisateur)).toEqual([baraka]);
  });

  it('chacun peut choisir sa langue, pas une langue inconnue', async () => {
    await b.en(amani, `update profils set langue = 'ln' where id = $1`, [amani]);
    await expect(b.en(amani, `update profils set langue = 'en' where id = $1`, [amani])).rejects.toThrow();
  });
});
