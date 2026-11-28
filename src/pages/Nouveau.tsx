import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Alerte, Page } from '../components/ui';
import { rpc } from '../lib/supabase';
import { argent, erreur, FREQUENCES, type Devise, type Frequence } from '../lib/zunga';

const aujourdhui = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function Nouveau() {
  const aller = useNavigate();
  const [f, setF] = useState({ nom: '', montant: '20', devise: 'USD' as Devise, frequence: 'hebdo' as Frequence, debut: aujourdhui(), taille: '6' });
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState('');
  const maj = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const montant = Number(f.montant) || 0;
  const taille = Number(f.taille) || 0;

  async function creer(e: FormEvent) {
    e.preventDefault();
    setOccupe(true);
    setMessage('');
    try {
      const id = await rpc<string>('creer_groupe', {
        p_nom: f.nom, p_montant: montant, p_devise: f.devise, p_frequence: f.frequence, p_debut: f.debut, p_taille: taille,
      });
      aller(`/groupe/${id}`, { replace: true });
    } catch (err) {
      setMessage(erreur(err));
      setOccupe(false);
    }
  }

  return (
    <Page retour="/">
      <h1>Nouvelle tontine</h1>
      <form className="carte formulaire" onSubmit={creer}>
        <label>
          Nom du groupe
          <input required minLength={2} maxLength={60} value={f.nom} onChange={maj('nom')} placeholder="Les mamans du marché Virunga" />
        </label>
        <div className="deux">
          <label>
            Cotisation par personne
            <input type="number" min={1} max={100000000} required value={f.montant} onChange={maj('montant')} />
          </label>
          <label>
            Monnaie
            <select value={f.devise} onChange={maj('devise')}>
              <option value="USD">Dollars ($)</option>
              <option value="CDF">Francs congolais (FC)</option>
            </select>
          </label>
        </div>
        <div className="deux">
          <label>
            Rythme
            <select value={f.frequence} onChange={maj('frequence')}>
              {Object.entries(FREQUENCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>
            Nombre de membres
            <input type="number" min={2} max={50} required value={f.taille} onChange={maj('taille')} />
          </label>
        </div>
        <label>
          Premier tour le
          <input type="date" min={aujourdhui()} required value={f.debut} onChange={maj('debut')} />
        </label>

        {montant > 0 && taille >= 2 ? (
          <p className="resume">
            Chaque tour, <b>{taille - 1} membres</b> versent {argent(montant, f.devise)} à celui dont c'est le tour :
            il reçoit <b>{argent(montant * (taille - 1), f.devise)}</b>. Après {taille} tours, tout le monde a reçu une fois.
          </p>
        ) : null}

        <button className="bouton plein" disabled={occupe}>{occupe ? 'Création…' : 'Créer et inviter'}</button>
        <Alerte>{message}</Alerte>
      </form>
    </Page>
  );
}
