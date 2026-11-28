import { argent, initiales, teinte, type Profil, type TourEtat } from '../lib/zunga';

const R = 120; // rayon de l'anneau
const C = 160; // centre

const point = (i: number, n: number, r = R) => {
  const a = (i / n) * 2 * Math.PI - Math.PI / 2;
  return [C + r * Math.cos(a), C + r * Math.sin(a)] as const;
};

/** Arc de cercle de la position i à i + part (en nombre de membres). */
function arc(i: number, part: number, n: number) {
  if (part <= 0) return '';
  const [x1, y1] = point(i, n);
  const [x2, y2] = point(i + Math.min(part, 0.999), n);
  const grand = part / n > 0.5 ? 1 : 0;
  return `M ${x1} ${y1} A ${R} ${R} 0 ${grand} 1 ${x2} ${y2}`;
}

/**
 * La tontine vue comme un cercle : chaque membre a sa place, l'argent avance
 * d'une place à chaque tour. Les arcs pleins sont les tours payés.
 */
export function Anneau({ tours, profils, moi }: { tours: TourEtat[]; profils: Map<string, Profil>; moi: string }) {
  const n = tours.length;
  const actuel = tours.find((t) => t.confirmees < t.attendues);
  const nom = (id: string) => profils.get(id)?.nom || 'Membre';
  return (
    <figure className="anneau" aria-label="Ordre de passage de la tontine">
      <svg viewBox="0 0 320 320" role="img">
        <circle cx={C} cy={C} r={R} className="anneau-fond" />
        {tours.map((t, i) => {
          const part = t.confirmees >= t.attendues ? 1 : t === actuel ? Math.max(t.confirmees / t.attendues, 0.04) : 0;
          return <path key={t.id} d={arc(i, part, n)} className={part === 1 ? 'anneau-plein' : 'anneau-encours'} />;
        })}
        {tours.map((t, i) => {
          const [x, y] = point(i, n);
          const courant = t === actuel;
          const r = courant ? 22 : n > 12 ? 11 : 16;
          return (
            <g key={t.id} className={courant ? 'anneau-membre courant' : 'anneau-membre'}>
              {courant && <circle cx={x} cy={y} r={r + 7} className="anneau-halo" />}
              <circle cx={x} cy={y} r={r} fill={teinte(t.beneficiaire)}
                stroke={t.beneficiaire === moi ? 'var(--lime)' : 'var(--carte)'} strokeWidth={3} />
              {r > 12 && (
                <text x={x} y={y} dy=".35em" textAnchor="middle" className="anneau-initiales" fontSize={courant ? 14 : 11}>
                  {initiales(nom(t.beneficiaire))}
                </text>
              )}
              <title>{`Tour ${t.numero} : ${nom(t.beneficiaire)}`}</title>
            </g>
          );
        })}
      </svg>
      <figcaption>
        {actuel ? (
          <>
            <span className="petit">Tour {actuel.numero} sur {n}</span>
            <strong>{argent(actuel.recu, actuel.devise)}</strong>
            <span className="petit">sur {argent(actuel.pot, actuel.devise)} pour</span>
            <span className="anneau-qui">{actuel.beneficiaire === moi ? 'toi' : nom(actuel.beneficiaire)}</span>
          </>
        ) : (
          <>
            <span className="petit">Tontine terminée</span>
            <strong>{n} tours</strong>
            <span className="petit">tout le monde a reçu</span>
          </>
        )}
      </figcaption>
    </figure>
  );
}
