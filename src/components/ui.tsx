import { CircleUserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { initiales, teinte } from '../lib/zunga';

export function Logo({ taille = 28 }: { taille?: number }) {
  return (
    <span className="logo">
      <img src="/logo.svg" alt="" width={taille} height={taille} />
      <span>zunga</span>
    </span>
  );
}

export function Pastille({ id, nom, taille = 36 }: { id: string; nom: string; taille?: number }) {
  return (
    <span className="pastille" style={{ background: teinte(id), width: taille, height: taille, fontSize: taille * 0.38 }} aria-hidden>
      {initiales(nom)}
    </span>
  );
}

export function Page({ children, retour }: { children: ReactNode; retour?: string }) {
  return (
    <>
      <header className="entete">
        {retour ? <Link to={retour} className="retour" aria-label="Retour">←</Link> : null}
        <Link to="/" className="entete-logo"><Logo /></Link>
        <Link to="/profil" className="entete-profil" aria-label="Mon profil"><CircleUserRound size={26} /></Link>
      </header>
      <main className="contenu">{children}</main>
    </>
  );
}

export function Chargement() {
  return <div className="chargement" role="status" aria-label="Chargement"><span /><span /><span /></div>;
}

export function Alerte({ children }: { children: ReactNode }) {
  return children ? <p className="alerte" role="alert">{children}</p> : null;
}
