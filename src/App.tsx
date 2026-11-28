import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { Chargement, Logo } from './components/ui';
import { SessionProvider, useSession } from './lib/session';
import { configure } from './lib/supabase';
import { Accueil } from './pages/Accueil';
import { Connexion } from './pages/Connexion';
import { Groupe } from './pages/Groupe';
import { Invitation, Rejoindre } from './pages/Invitation';
import { Conditions, Confidentialite } from './pages/Legal';
import { Nouveau } from './pages/Nouveau';
import { Profil } from './pages/Profil';

function Routes_() {
  const { session, pret } = useSession();
  const lieu = useLocation();
  // Pages publiques, lisibles sans compte (exigées par Google).
  if (lieu.pathname === '/confidentialite') return <Confidentialite />;
  if (lieu.pathname === '/conditions') return <Conditions />;
  if (!pret) return <Chargement />;
  // Non connecté : on montre la connexion, puis on revient sur la page demandée (ex. une invitation).
  if (!session) return <Connexion key={lieu.pathname} />;
  return (
    <Routes>
      <Route path="/" element={<Accueil />} />
      <Route path="/nouveau" element={<Nouveau />} />
      <Route path="/rejoindre" element={<Rejoindre />} />
      <Route path="/i/:code" element={<Invitation />} />
      <Route path="/groupe/:id" element={<Groupe />} />
      <Route path="/profil" element={<Profil />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App() {
  if (!configure) {
    return (
      <main className="accueil-public">
        <section className="carte connexion">
          <Logo taille={40} />
          <h2>Configuration manquante</h2>
          <p className="petit">Copie <code>.env.example</code> en <code>.env.local</code> et remplis l'adresse et la clé de ton projet Supabase.</p>
        </section>
      </main>
    );
  }
  return (
    <SessionProvider>
      <BrowserRouter>
        <Routes_ />
      </BrowserRouter>
    </SessionProvider>
  );
}
