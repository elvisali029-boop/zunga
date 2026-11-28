import { Plus, Ticket } from 'lucide-react';
import { Link } from 'react-router';
import { Alerte, Chargement, Page } from '../components/ui';
import { useCharger } from '../lib/charger';
import { useMoi } from '../lib/session';
import { supabase } from '../lib/supabase';
import {
  argent, dateCourte, FREQUENCES, monEtat, relatif, tourActuel,
  type Cotisation, type Groupe, type TourEtat,
} from '../lib/zunga';

async function chargerAccueil(moi: string) {
  const { data: m, error } = await supabase.from('membres').select('groupes(*)').eq('utilisateur_id', moi);
  if (error) throw error;
  const groupes = (m ?? []).map((x) => x.groupes as unknown as Groupe).filter(Boolean);
  const ids = groupes.map((g) => g.id);
  const [tours, cotis] = await Promise.all([
    supabase.from('tours_etat').select('*').in('groupe_id', ids),
    supabase.from('cotisations').select('*').eq('membre', moi),
  ]);
  if (tours.error) throw tours.error;
  if (cotis.error) throw cotis.error;
  const ordre = { en_cours: 0, ouvert: 1, termine: 2 };
  groupes.sort((a, b) => ordre[a.statut] - ordre[b.statut] || a.nom.localeCompare(b.nom));
  return { groupes, tours: tours.data as TourEtat[], cotisations: cotis.data as Cotisation[] };
}

export function Accueil() {
  const moi = useMoi();
  const { data, erreur, chargement } = useCharger(() => chargerAccueil(moi), [moi]);

  return (
    <Page>
      <div className="titre-ligne">
        <h1>Mes tontines</h1>
        <div className="actions">
          <Link to="/rejoindre" className="bouton"><Ticket size={18} /> J'ai un code</Link>
          <Link to="/nouveau" className="bouton plein"><Plus size={18} /> Créer</Link>
        </div>
      </div>
      <Alerte>{erreur}</Alerte>
      {chargement && !data ? <Chargement /> : null}
      {data && data.groupes.length === 0 ? (
        <div className="vide carte">
          <h2>Aucune tontine pour l'instant</h2>
          <p>Crée la tienne et invite tes proches avec un lien, ou entre le code qu'on t'a donné.</p>
        </div>
      ) : null}
      <ul className="liste-groupes">
        {data?.groupes.map((g) => {
          const tours = data.tours.filter((t) => t.groupe_id === g.id);
          const t = tourActuel(tours);
          const etat = t ? monEtat(t, moi, data.cotisations) : null;
          return (
            <li key={g.id}>
              <Link to={`/groupe/${g.id}`} className={`carte groupe-carte ${g.statut}`}>
                <div className="groupe-haut">
                  <h2>{g.nom}</h2>
                  <span className={`etiquette ${g.statut}`}>
                    {g.statut === 'ouvert' ? 'Inscriptions' : g.statut === 'en_cours' ? 'En cours' : 'Terminée'}
                  </span>
                </div>
                <p className="petit">{argent(g.montant, g.devise)} · {FREQUENCES[g.frequence].toLowerCase()}</p>
                {g.statut === 'en_cours' && t ? (
                  <>
                    <div className="progression" aria-label={`Tour ${t.numero} sur ${tours.length}`}>
                      {tours.sort((a, b) => a.numero - b.numero).map((x) => (
                        <span key={x.id} className={x.numero < t.numero ? 'fait' : x.numero === t.numero ? 'actuel' : ''} />
                      ))}
                    </div>
                    <p className={`a-faire ${etat?.type}`}>
                      {etat?.type === 'beneficiaire' && <>C'est ton tour : {argent(t.recu, t.devise)} reçus sur {argent(t.pot, t.devise)}</>}
                      {etat?.type === 'a_payer' && (etat.enRetard
                        ? <>En retard : ta cotisation était due {relatif(t.echeance)}</>
                        : <>À payer {relatif(t.echeance)} ({dateCourte(t.echeance)})</>)}
                      {etat?.type === 'refusee' && <>Paiement refusé : à renvoyer</>}
                      {etat?.type === 'en_attente' && <>Paiement envoyé, en attente de confirmation</>}
                      {etat?.type === 'paye' && <>Payé pour ce tour. Prochain bénéficiaire le {dateCourte(t.echeance)}</>}
                    </p>
                  </>
                ) : null}
                {g.statut === 'ouvert' ? <p className="a-faire">En attente des membres, début prévu le {dateCourte(g.debut)}</p> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </Page>
  );
}
