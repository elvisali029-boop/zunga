import { useState, type FormEvent } from 'react';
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
      </section>
    </main>
  );
}
