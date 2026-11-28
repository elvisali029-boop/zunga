import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Alerte, Chargement, Page } from '../components/ui';
import { useCharger } from '../lib/charger';
import { rpc } from '../lib/supabase';
import { argent, dateCourte, erreur, FREQUENCES, type Devise, type Frequence } from '../lib/zunga';

interface Apercu {
  id: string; nom: string; montant: number; devise: Devise; frequence: Frequence; debut: string;
  taille: number; inscrits: number; statut: string; responsable: string | null; deja_membre: boolean;
}

/** Saisie manuelle d'un code d'invitation. */
export function Rejoindre() {
  const aller = useNavigate();
  const [code, setCode] = useState('');
  const envoyer = (e: FormEvent) => {
    e.preventDefault();
    aller(`/i/${code.trim().toUpperCase()}`);
  };
  return (
    <Page retour="/">
      <h1>Rejoindre une tontine</h1>
      <form className="carte formulaire" onSubmit={envoyer}>
        <label>
          Code d'invitation
          <input required minLength={8} maxLength={8} value={code} onChange={(e) => setCode(e.target.value)}
            className="code" placeholder="K7M2QX9P" autoCapitalize="characters" />
        </label>
        <button className="bouton plein">Voir le groupe</button>
      </form>
    </Page>
  );
}

/** Page ouverte depuis un lien ou un QR code d'invitation. */
export function Invitation() {
  const { code = '' } = useParams();
  const aller = useNavigate();
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState('');
  const { data, erreur: err, chargement } = useCharger(
    () => rpc<Apercu[]>('apercu_invitation', { p_code: code }).then((r) => r[0] ?? null), [code]);

  async function entrer() {
    setOccupe(true);
    try {
      const id = await rpc<string>('rejoindre_groupe', { p_code: code });
      aller(`/groupe/${id}`, { replace: true });
    } catch (e) {
      setMessage(erreur(e));
      setOccupe(false);
    }
  }

  return (
    <Page retour="/">
      <Alerte>{err}</Alerte>
      {chargement ? <Chargement /> : null}
      {!chargement && !data ? (
        <div className="carte vide"><h2>Invitation introuvable</h2><p>Vérifie le code : 8 lettres et chiffres.</p></div>
      ) : null}
      {data ? (
        <div className="carte invitation">
          <p className="petit">{data.responsable ?? 'Quelqu’un'} t'invite dans</p>
          <h1>{data.nom}</h1>
          <dl className="faits">
            <div><dt>Cotisation</dt><dd>{argent(data.montant, data.devise)}</dd></div>
            <div><dt>Rythme</dt><dd>{FREQUENCES[data.frequence]}</dd></div>
            <div><dt>Tu recevras</dt><dd>{argent(data.montant * (data.taille - 1), data.devise)}</dd></div>
            <div><dt>Début</dt><dd>{dateCourte(data.debut)}</dd></div>
          </dl>
          <p className="petit">{data.inscrits} membre{data.inscrits > 1 ? 's' : ''} sur {data.taille}</p>
          {data.deja_membre ? (
            <button className="bouton plein" onClick={() => aller(`/groupe/${data.id}`)}>Ouvrir le groupe</button>
          ) : data.statut !== 'ouvert' ? (
            <p className="alerte">Cette tontine a déjà commencé.</p>
          ) : (
            <button className="bouton plein" disabled={occupe} onClick={entrer}>{occupe ? 'Entrée…' : 'Rejoindre'}</button>
          )}
          <Alerte>{message}</Alerte>
        </div>
      ) : null}
    </Page>
  );
}
