import { Link } from 'react-router';
import { Logo } from '../components/ui';

const CONTACT = 'elvisali029@gmail.com';
const MAJ = '28 novembre 2026';

function Cadre({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <main className="texte-legal">
      <Link to="/" style={{ textDecoration: 'none' }}><Logo /></Link>
      <h1 style={{ marginTop: 24 }}>{titre}</h1>
      <p className="petit">Mis à jour le {MAJ}</p>
      {children}
      <p className="petit" style={{ marginTop: 32 }}>Contact : <a href={`mailto:${CONTACT}`}>{CONTACT}</a></p>
    </main>
  );
}

export function Confidentialite() {
  return (
    <Cadre titre="Confidentialité">
      <p>Zunga aide des groupes à gérer une tontine. Voici ce que l'appli garde et pourquoi.</p>
      <h2>Ce que nous gardons</h2>
      <ul>
        <li><b>Ton compte</b> : ton adresse e-mail et, si tu te connectes avec Google, ton nom. Rien d'autre n'est demandé à Google.</li>
        <li><b>Ton profil</b> : le nom affiché et, si tu le donnes, ton numéro mobile money.</li>
        <li><b>Tes tontines</b> : les groupes, l'ordre de passage, les cotisations déclarées et confirmées, et le registre de ce qui s'y passe.</li>
      </ul>
      <h2>Qui peut le voir</h2>
      <p>
        Seuls les membres d'un même groupe voient ce groupe, ses cotisations, son registre, et le nom et le numéro des autres
        membres. Personne d'autre ne peut les lire : c'est imposé par la base de données elle-même.
      </p>
      <h2>Ce que nous ne faisons pas</h2>
      <p>
        Zunga ne déplace pas d'argent : les paiements se font hors de l'appli (mobile money, espèces). Nous ne vendons ni ne
        partageons tes données, et il n'y a pas de publicité.
      </p>
      <h2>Où sont les données</h2>
      <p>Chez Supabase (serveurs en Irlande) pour la base, et chez Vercel pour le site.</p>
      <h2>Supprimer ton compte</h2>
      <p>
        Écris-nous à l'adresse ci-dessous. Le registre d'un groupe n'est jamais modifié, mais ton nom n'y apparaît plus une fois
        ton compte supprimé.
      </p>
    </Cadre>
  );
}

export function Conditions() {
  return (
    <Cadre titre="Conditions d'utilisation">
      <p>En utilisant Zunga, tu acceptes ces conditions simples.</p>
      <h2>Ce qu'est Zunga</h2>
      <p>
        Un outil pour organiser une tontine : qui cotise, qui reçoit, quand, et qui a payé. Zunga n'est ni une banque ni un
        service de paiement : il ne garde pas d'argent et n'en transfère pas.
      </p>
      <h2>Ta responsabilité</h2>
      <ul>
        <li>Ne déclare un paiement que si tu l'as vraiment fait ; ne confirme que ce que tu as vraiment reçu.</li>
        <li>Les accords entre membres (montants, retards, exclusions) restent l'affaire du groupe.</li>
        <li>N'utilise pas Zunga pour tromper d'autres personnes.</li>
      </ul>
      <h2>Le service</h2>
      <p>
        Zunga est fourni tel quel, en version de test. Nous faisons de notre mieux pour qu'il fonctionne et que tes données
        soient protégées, sans pouvoir le garantir. Nous pouvons fermer un compte qui sert à tromper d'autres membres.
      </p>
    </Cadre>
  );
}
