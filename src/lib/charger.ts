import { useCallback, useEffect, useState } from 'react';
import { erreur } from './zunga';

/** Charge des données, recharge à la demande et quand on revient sur l'onglet. */
export function useCharger<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [etat, setEtat] = useState<{ data?: T; erreur?: string; chargement: boolean }>({ chargement: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const charger = useCallback(fn, deps);
  const recharger = useCallback(async () => {
    try {
      setEtat({ data: await charger(), chargement: false });
    } catch (e) {
      setEtat((x) => ({ ...x, erreur: erreur(e), chargement: false }));
    }
  }, [charger]);
  useEffect(() => {
    setEtat({ chargement: true });
    void recharger();
    const auRetour = () => document.visibilityState === 'visible' && void recharger();
    document.addEventListener('visibilitychange', auRetour);
    return () => document.removeEventListener('visibilitychange', auRetour);
  }, [recharger]);
  return { ...etat, recharger };
}
