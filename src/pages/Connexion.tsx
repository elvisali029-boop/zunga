import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Alerte, Logo } from '../components/ui';
import { supabase } from '../lib/supabase';
import { erreur } from '../lib/zunga';

/** Connexion sans mot de passe : un lien arrive par e-mail. */
export function Connexion() {
  const [email, setEmail] = useState('');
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

  async function google() {
    setMessage('');
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.href },
    });
    if (error) setMessage(erreur(error));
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
            <button type="button" className="bouton google" onClick={google}>
              <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
                <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>
                <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
                <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
                <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/>
              </svg>
              Continuer avec Google
            </button>
            <p className="ou"><span>ou par e-mail</span></p>
            <label>
              Ton adresse e-mail
              <input type="email" required autoComplete="email" value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="nom@exemple.com" />
            </label>
            <button className="bouton plein" disabled={occupe}>{occupe ? 'Envoi…' : 'Recevoir mon lien'}</button>
            <p className="petit">Pas de mot de passe à retenir : on t'envoie un lien à chaque connexion.</p>
          </form>
        ) : (
          <div className="envoye">
            <h2>Regarde tes e-mails</h2>
            <p>Un lien de connexion a été envoyé à <b>{email}</b>. Ouvre-le sur cet appareil : tu reviendras ici, connecté.</p>
            <p className="petit">Rien reçu ? Regarde dans les spams, ou attends une minute avant de redemander.</p>
            <button type="button" className="bouton" onClick={() => setEnvoye(false)}>Changer d'adresse</button>
          </div>
        )}
        <Alerte>{message}</Alerte>
        <p className="petit legal"><Link to="/confidentialite">Confidentialité</Link> · <Link to="/conditions">Conditions</Link> · Créé par <a href="https://elvisali029-boop.github.io/">Iro007</a></p>
      </section>
    </main>
  );
}
