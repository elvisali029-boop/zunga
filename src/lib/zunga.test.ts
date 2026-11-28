import { describe, expect, it } from 'vitest';
import { argent, initiales, monEtat, phrase, relatif, tourActuel, type Cotisation, type TourEtat } from './zunga';

const tour = (numero: number, confirmees: number, extra: Partial<TourEtat> = {}): TourEtat => ({
  id: `t${numero}`, groupe_id: 'g', numero, beneficiaire: `u${numero}`, echeance: '2026-12-01',
  montant: 20, devise: 'USD', attendues: 2, declarees: 0, confirmees, recu: confirmees * 20, pot: 40, ...extra,
});
const cot = (statut: Cotisation['statut']): Cotisation => ({ id: 'c', tour_id: 't1', membre: 'moi', statut, note: null, declaree_le: '' });
const auj = new Date(2026, 11, 1); // 1er décembre 2026

describe('calculs', () => {
  it('formate les montants en dollars et en francs', () => {
    expect(argent(1500, 'USD')).toMatch(/^1\s500\s\$/);
    expect(argent(50000, 'CDF').replace(/\s/g, ' ')).toBe('50 000 FC');
  });

  it("trouve le premier tour qui n'est pas entièrement payé", () => {
    expect(tourActuel([tour(2, 0), tour(1, 2), tour(3, 0)])?.numero).toBe(2);
    expect(tourActuel([tour(1, 2), tour(2, 2)])).toBeUndefined();
  });

  it('dit à chacun ce qu’il doit faire', () => {
    const t = tour(1, 0);
    expect(monEtat(t, 'u1', [], auj).type).toBe('beneficiaire');
    expect(monEtat(t, 'moi', [], auj)).toEqual({ type: 'a_payer', enRetard: false });
    expect(monEtat(t, 'moi', [], new Date(2026, 11, 3))).toEqual({ type: 'a_payer', enRetard: true });
    expect(monEtat(t, 'moi', [cot('declaree')], auj).type).toBe('en_attente');
    expect(monEtat(t, 'moi', [cot('refusee')], auj).type).toBe('refusee');
    expect(monEtat(t, 'moi', [cot('confirmee')], auj).type).toBe('paye');
  });

  it('écrit les dates relatives', () => {
    expect(relatif('2026-12-01', auj)).toBe("aujourd'hui");
    expect(relatif('2026-12-02', auj)).toBe('demain');
    expect(relatif('2026-12-08', auj)).toBe('dans 7 jours');
    expect(relatif('2026-11-28', auj)).toBe('il y a 3 jours');
  });

  it('fait des initiales', () => {
    expect(initiales('mama Amani kabila')).toBe('MA');
    expect(initiales('  ')).toBe('?');
  });

  it('raconte le registre en phrases', () => {
    const nom = (id: string) => ({ a: 'Amani', b: 'Baraka' })[id] ?? '?';
    expect(phrase({ id: 1, acteur: 'a', action: 'cotisation_confirmee', details: { tour: 2, membre: 'b' }, le: '' }, nom))
      .toBe('Amani a confirmé la cotisation de Baraka (tour 2)');
    expect(phrase({ id: 2, acteur: 'a', action: 'groupe_demarre', details: { tirage: true }, le: '' }, nom))
      .toBe('Amani a lancé la tontine (ordre tiré au sort)');
  });
});
