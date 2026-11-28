import { LogOut } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Alerte, Chargement, Page, Pastille } from '../components/ui';
import { useCharger } from '../lib/charger';
import { useMoi, useSession } from '../lib/session';
import { rpc, supabase } from '../lib/supabase';
import { erreur, type Profil as P } from '../lib/zunga';

export interface Fiabilite { confirmees: number; a_temps: number; en_retard: number }

export function Score({ f }: { f: Fiabilite }) {
  const total = f.confirmees + f.en_retard;
  if (total === 0) return <p className="petit">Pas encore d'historique de paiement.</p>;
  const pct = Math.round((f.a_temps / total) * 100);
  return (
    <div className="score">
      <div className="score-jauge" style={{ ['--p' as string]: `${pct}%` }}><b>{pct}%</b></div>
      <p>
        A payé à temps <b>{f.a_temps} fois sur {total}</b>.
        {f.en_retard > 0 ? <> {f.en_retard} paiement{f.en_retard > 1 ? 's' : ''} en retard.</> : null}
      </p>
    </div>
  );
}

export function Profil() {
  const moi = useMoi();
  const email = useSession().session?.user.email;
  const { data, erreur: err } = useCharger(async () => {
    const [p, f] = await Promise.all([
      supabase.from('profils').select('*').eq('id', moi).single(),
      rpc<Fiabilite[]>('fiabilite', { p_utilisateur: moi }),
    ]);
    if (p.error) throw p.error;
    return { profil: p.data as P, fiabilite: f[0]! };
  }, [moi]);
  const [nom, setNom] = useState('');
  const [tel, setTel] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (data) {
      setNom(data.profil.nom);
      setTel(data.profil.telephone ?? '');
    }
  }, [data]);

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from('profils').update({ nom: nom.trim(), telephone: tel.trim() || null }).eq('id', moi);
    setMessage(error ? erreur(error) : 'Enregistré.');
  }

  return (
    <Page retour="/">
      <Alerte>{err}</Alerte>
      {!data ? <Chargement /> : (
        <>
          <div className="profil-tete">
            <Pastille id={moi} nom={nom || '?'} taille={64} />
            <div><h1>{nom || 'Mon profil'}</h1><p className="petit">{email}</p></div>
          </div>
          <section className="carte">
            <h2>Ma fiabilité</h2>
            <Score f={data.fiabilite} />
          </section>
          <form className="carte formulaire" onSubmit={enregistrer}>
            <h2>Mes informations</h2>
            <label>Nom affiché<input required maxLength={60} value={nom} onChange={(e) => setNom(e.target.value)} /></label>
            <label>
              Téléphone mobile money <span className="petit">(visible par les membres de tes groupes)</span>
              <input type="tel" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="+243 81 234 5678" pattern="\+?[0-9 ]{6,20}" />
            </label>
            <button className="bouton plein">Enregistrer</button>
            {message ? <p className="petit">{message}</p> : null}
          </form>
          <button className="bouton" onClick={() => supabase.auth.signOut()}><LogOut size={18} /> Se déconnecter</button>
        </>
      )}
    </Page>
  );
}
