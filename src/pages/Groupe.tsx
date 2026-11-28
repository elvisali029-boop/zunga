import { ArrowDown, ArrowUp, Check, Copy, Dices, Phone, Share2, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Anneau } from '../components/Anneau';
import { Alerte, Chargement, Page, Pastille } from '../components/ui';
import { useCharger } from '../lib/charger';
import { useMoi } from '../lib/session';
import { rpc, supabase } from '../lib/supabase';
import {
  argent, dateCourte, erreur, estPasse, FREQUENCES, monEtat, phrase, relatif, tourActuel,
  type Cotisation, type Groupe as G, type Ligne, type Membre, type Profil, type TourEtat,
} from '../lib/zunga';

async function chargerGroupe(id: string) {
  const [g, m, t, c, j] = await Promise.all([
    supabase.from('groupes').select('*').eq('id', id).maybeSingle(),
    supabase.from('membres').select('*').eq('groupe_id', id),
    supabase.from('tours_etat').select('*').eq('groupe_id', id).order('numero'),
    supabase.from('cotisations').select('*, tours!inner(groupe_id)').eq('tours.groupe_id', id),
    supabase.from('journal').select('*').eq('groupe_id', id).order('id', { ascending: false }).limit(40),
  ]);
  for (const r of [g, m, t, c, j]) if (r.error) throw r.error;
  const membres = m.data as Membre[];
  const p = await supabase.from('profils').select('*').in('id', membres.map((x) => x.utilisateur_id));
  if (p.error) throw p.error;
  return {
    groupe: g.data as G | null,
    membres,
    tours: t.data as TourEtat[],
    cotisations: c.data as Cotisation[],
    journal: j.data as Ligne[],
    profils: new Map((p.data as Profil[]).map((x) => [x.id, x])),
  };
}

type Donnees = Awaited<ReturnType<typeof chargerGroupe>>;

export function Groupe() {
  const { id = '' } = useParams();
  const moi = useMoi();
  const { data, erreur: err, chargement, recharger } = useCharger(() => chargerGroupe(id), [id]);
  const [message, setMessage] = useState('');

  /** Appelle une fonction de la base puis recharge la page. */
  const agir = async (nom: string, args: Record<string, unknown>) => {
    setMessage('');
    try {
      await rpc(nom, args);
      await recharger();
      return true;
    } catch (e) {
      setMessage(erreur(e));
      return false;
    }
  };

  if (chargement && !data) return <Page retour="/"><Chargement /></Page>;
  if (!data?.groupe) return <Page retour="/"><Alerte>{err ?? 'Groupe introuvable.'}</Alerte></Page>;
  const { groupe } = data;
  const responsable = data.membres.some((m) => m.utilisateur_id === moi && m.role === 'responsable');

  return (
    <Page retour="/">
      <div className="groupe-titre">
        <h1>{groupe.nom}</h1>
        <p className="petit">
          {argent(groupe.montant, groupe.devise)} par personne · {FREQUENCES[groupe.frequence].toLowerCase()} ·{' '}
          {groupe.taille} membres
        </p>
      </div>
      <Alerte>{message || err}</Alerte>
      {groupe.statut === 'ouvert'
        ? <Preparation d={data} moi={moi} responsable={responsable} agir={agir} />
        : <EnCours d={data} moi={moi} responsable={responsable} agir={agir} />}
      <Registre d={data} />
    </Page>
  );
}

type Props = { d: Donnees; moi: string; responsable: boolean; agir: (nom: string, args: Record<string, unknown>) => Promise<boolean> };
const nomDe = (d: Donnees, moi: string) => (id: string) => (id === moi ? 'Toi' : d.profils.get(id)?.nom || 'Un membre');

/* ───────── Avant le début : inviter, choisir l'ordre, lancer ───────── */

function Preparation({ d, moi, responsable, agir }: Props) {
  const aller = useNavigate();
  const g = d.groupe!;
  const lien = `${window.location.origin}/i/${g.code}`;
  const [qr, setQr] = useState('');
  const [copie, setCopie] = useState(false);
  const [ordre, setOrdre] = useState<string[] | null>(null);
  const nom = nomDe(d, moi);
  const ids = d.membres.map((m) => m.utilisateur_id);

  useEffect(() => {
    QRCode.toDataURL(lien, { margin: 1, width: 360, color: { dark: '#0f3d2e', light: '#ffffff' } }).then(setQr);
  }, [lien]);

  async function partager() {
    const texte = `Rejoins ma tontine « ${g.nom} » sur Zunga : ${argent(g.montant, g.devise)} ${FREQUENCES[g.frequence].toLowerCase()}.`;
    if (navigator.share) {
      await navigator.share({ title: 'Zunga', text: texte, url: lien }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(`${texte} ${lien}`);
      setCopie(true);
    }
  }

  const deplacer = (i: number, de: number) => {
    const o = [...(ordre ?? ids)];
    [o[i], o[i + de]] = [o[i + de]!, o[i]!];
    setOrdre(o);
  };

  return (
    <>
      <section className="carte invite">
        <div>
          <h2>Inviter des membres</h2>
          <p className="petit">Fais scanner ce code ou envoie le lien. {d.membres.length} sur {g.taille} pour l'instant.</p>
          <p className="code-grand">{g.code}</p>
          <div className="actions">
            <button className="bouton plein" onClick={partager}><Share2 size={18} /> Partager</button>
            <button className="bouton" onClick={() => navigator.clipboard.writeText(lien).then(() => setCopie(true))}>
              {copie ? <Check size={18} /> : <Copy size={18} />} {copie ? 'Copié' : 'Copier le lien'}
            </button>
          </div>
        </div>
        {qr ? <img src={qr} alt={`QR code pour rejoindre ${g.nom}`} className="qr" width={180} height={180} /> : null}
      </section>

      <section className="carte">
        <h2>{ordre ? 'Ordre de passage' : 'Membres'}</h2>
        <ol className="membres">
          {(ordre ?? ids).map((uid, i, liste) => (
            <li key={uid}>
              <Pastille id={uid} nom={d.profils.get(uid)?.nom ?? '?'} />
              <span className="membre-nom">
                {ordre ? <b className="rang">{i + 1}.</b> : null} {nom(uid)}
                {d.membres.find((m) => m.utilisateur_id === uid)?.role === 'responsable' ? <em className="etiquette">responsable</em> : null}
              </span>
              {ordre ? (
                <span className="fleches">
                  <button className="icone" disabled={i === 0} onClick={() => deplacer(i, -1)} aria-label="Monter"><ArrowUp size={18} /></button>
                  <button className="icone" disabled={i === liste.length - 1} onClick={() => deplacer(i, 1)} aria-label="Descendre"><ArrowDown size={18} /></button>
                </span>
              ) : null}
            </li>
          ))}
        </ol>

        {responsable ? (
          d.membres.length < 2 ? <p className="petit">Il faut au moins un autre membre pour lancer la tontine.</p> : (
            <div className="lancer">
              {ordre ? (
                <>
                  <button className="bouton plein" onClick={() => agir('demarrer_groupe', { p_groupe: g.id, p_ordre: ordre })}>
                    Lancer avec cet ordre
                  </button>
                  <button className="bouton lien" onClick={() => setOrdre(null)}>Annuler</button>
                </>
              ) : (
                <>
                  <button className="bouton plein" onClick={() => agir('demarrer_groupe', { p_groupe: g.id })}>
                    <Dices size={18} /> Tirer l'ordre au sort et lancer
                  </button>
                  <button className="bouton" onClick={() => setOrdre(ids)}>Choisir l'ordre</button>
                </>
              )}
              <p className="petit">
                Le lancement ferme les inscriptions. {d.membres.length < g.taille
                  ? `La tontine passera à ${d.membres.length} membres.` : null} Le tirage est noté dans le registre.
              </p>
            </div>
          )
        ) : (
          <button className="bouton lien" onClick={async () => { if (await agir('quitter_groupe', { p_groupe: g.id })) aller('/'); }}>
            Quitter ce groupe
          </button>
        )}
      </section>
    </>
  );
}

/* ───────── Pendant la tontine ───────── */

function EnCours({ d, moi, responsable, agir }: Props) {
  const nom = nomDe(d, moi);
  const actuel = tourActuel(d.tours);
  const [choisi, setChoisi] = useState<string | null>(null);
  const tour = d.tours.find((t) => t.id === choisi) ?? actuel ?? d.tours[d.tours.length - 1]!;

  return (
    <>
      <Anneau tours={d.tours} profils={d.profils} moi={moi} />
      <TourDetail d={d} moi={moi} responsable={responsable} agir={agir} tour={tour} />
      <section className="carte">
        <h2>Calendrier</h2>
        <ol className="calendrier">
          {d.tours.map((t) => {
            const fini = t.confirmees >= t.attendues;
            return (
              <li key={t.id}>
                <button className={`ligne-tour ${t.id === tour.id ? 'choisi' : ''} ${fini ? 'fini' : ''}`} onClick={() => setChoisi(t.id)}>
                  <span className="numero">{t.numero}</span>
                  <Pastille id={t.beneficiaire} nom={d.profils.get(t.beneficiaire)?.nom ?? '?'} taille={30} />
                  <span className="membre-nom">{nom(t.beneficiaire)}</span>
                  <span className="petit">{dateCourte(t.echeance)}</span>
                  <span className={`etat ${fini ? 'ok' : t === actuel ? 'encours' : ''}`}>
                    {fini ? <Check size={16} /> : `${t.confirmees}/${t.attendues}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}

function TourDetail({ d, moi, responsable, agir, tour }: Props & { tour: TourEtat }) {
  const nom = nomDe(d, moi);
  const [note, setNote] = useState('');
  const etat = monEtat(tour, moi, d.cotisations);
  const peutConfirmer = responsable || tour.beneficiaire === moi;
  const telephone = d.profils.get(tour.beneficiaire)?.telephone;
  const payeurs = useMemo(
    () => d.membres.map((m) => m.utilisateur_id).filter((u) => u !== tour.beneficiaire)
      .sort((a, b) => (d.membres.find((m) => m.utilisateur_id === a)!.position ?? 0) - (d.membres.find((m) => m.utilisateur_id === b)!.position ?? 0)),
    [d.membres, tour.beneficiaire]);

  return (
    <section className="carte tour">
      <div className="tour-tete">
        <div>
          <p className="petit">Tour {tour.numero} · {estPasse(tour.echeance) ? 'échéance passée' : 'échéance'} {relatif(tour.echeance)}</p>
          <h2>{tour.beneficiaire === moi ? "C'est ton tour" : `Pour ${nom(tour.beneficiaire)}`}</h2>
        </div>
        <p className="montant">{argent(tour.recu, tour.devise)}<span> / {argent(tour.pot, tour.devise)}</span></p>
      </div>

      {etat.type === 'a_payer' || etat.type === 'refusee' ? (
        <form className="payer" onSubmit={async (e) => { e.preventDefault(); if (await agir('declarer_cotisation', { p_tour: tour.id, p_note: note })) setNote(''); }}>
          <p>
            {etat.type === 'refusee' ? 'Ton paiement a été refusé. ' : null}
            Envoie <b>{argent(tour.montant, tour.devise)}</b> à {nom(tour.beneficiaire)}
            {telephone ? <> au <a href={`tel:${telephone.replace(/\s/g, '')}`} className="tel"><Phone size={14} /> {telephone}</a></> : null},
            puis signale-le ici.
          </p>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Référence du transfert (facultatif)" />
          <button className="bouton plein">J'ai payé</button>
        </form>
      ) : null}
      {etat.type === 'en_attente' ? <p className="info">Paiement envoyé. {nom(tour.beneficiaire)} doit le confirmer.</p> : null}

      <ul className="payeurs">
        {payeurs.map((u) => {
          const c = d.cotisations.find((x) => x.tour_id === tour.id && x.membre === u);
          return (
            <li key={u}>
              <Pastille id={u} nom={d.profils.get(u)?.nom ?? '?'} taille={32} />
              <span className="membre-nom">
                {nom(u)}
                {c?.note ? <small className="petit">« {c.note} »</small> : null}
              </span>
              {!c ? <span className={`etat ${estPasse(tour.echeance) ? 'retard' : ''}`}>{estPasse(tour.echeance) ? 'En retard' : 'Pas encore'}</span>
                : c.statut === 'confirmee' ? <span className="etat ok"><Check size={14} /> Reçu</span>
                : c.statut === 'refusee' ? <span className="etat retard">Refusé</span>
                : peutConfirmer && u !== moi ? (
                  <span className="confirmer">
                    <button className="icone non" onClick={() => agir('traiter_cotisation', { p_cotisation: c.id, p_accepte: false })} aria-label={`Refuser le paiement de ${nom(u)}`}><X size={18} /></button>
                    <button className="bouton petit-bouton plein" onClick={() => agir('traiter_cotisation', { p_cotisation: c.id, p_accepte: true })}>Confirmer</button>
                  </span>
                ) : <span className="etat encours">À confirmer</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Registre({ d }: { d: Donnees }) {
  const nom = (id: string) => d.profils.get(id)?.nom || 'Un ancien membre';
  if (!d.journal.length) return null;
  return (
    <details className="carte registre">
      <summary><h2>Registre</h2><span className="petit">Tout est noté, rien ne s'efface</span></summary>
      <ol>
        {d.journal.map((l) => (
          <li key={l.id}>
            <time className="petit">{new Date(l.le).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>
            <span>{phrase(l, nom)}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}
