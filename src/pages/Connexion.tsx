import { useState, type FormEvent } from 'react';
import { Alerte, Logo } from '../components/ui';
import { supabase } from '../lib/supabase';
import { erreur } from '../lib/zunga';

/** Connexion sans mot de passe : un code (ou un lien) arrive par e-mail. */
export function Connexion() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [envoye, setEnvoye] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState('');

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    setOccupe(true);
    setMessage('');
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.href },
    });
    setOccupe(false);
    if (error) setMessage(erreur(error));
    else setEnvoye(true);
  }

  async function verifier(e: FormEvent) {
    e.preventDefault();
    setOccupe(true);
    setMessage('');
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
    setOccupe(false);
    if (error) setMessage('Code incorrect ou expiré.');
  }

  return (
    <main className="accueil-public">
      <section className="vitrine">
        <Logo taille={40} />
        <h1>La tontine,<br /><em>sans cahier</em><br />ni disputes.</h1>
        <p>
          Chaque membre voit qui a payé, qui reçoit et quand. Les cotisations sont confirmées
          par le bénéficiaire et notées dans un registre que personne ne peut effacer.
        </p>
        <ul className="vitrine-points">
          <li><b>Ordre de passage</b> tiré au sort devant tout le monde</li>
          <li><b>Paiements confirmés</b> par celui qui reçoit</li>
          <li><b>Score de fiabilité</b> pour choisir ses partenaires</li>
        </ul>
      </section>

      <section className="carte connexion">
        {!envoye ? (
          <form onSubmit={envoyer}>
            <h2>Entrer dans Zunga</h2>
            <label>
              Ton adresse e-mail
              <input type="email" required autoComplete="email" value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="nom@exemple.com" />
            </label>
            <button className="bouton plein" disabled={occupe}>{occupe ? 'Envoi…' : 'Recevoir mon code'}</button>
            <p className="petit">Pas de mot de passe à retenir : on t'envoie un code à chaque connexion.</p>
          </form>
        ) : (
          <form onSubmit={verifier}>
            <h2>Regarde tes e-mails</h2>
            <p className="petit">Un code a été envoyé à <b>{email}</b>. Tu peux aussi cliquer sur le lien du message.</p>
            <label>
              Code reçu
              <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,8}" required
                value={code} onChange={(e) => setCode(e.target.value)} className="code" placeholder="123456" />
            </label>
            <button className="bouton plein" disabled={occupe}>{occupe ? 'Vérification…' : 'Valider'}</button>
            <button type="button" className="bouton lien" onClick={() => { setEnvoye(false); setCode(''); }}>
              Changer d'adresse
            </button>
          </form>
        )}
        <Alerte>{message}</Alerte>
      </section>
    </main>
  );
}
