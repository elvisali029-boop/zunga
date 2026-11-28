# Zunga

**La tontine, sans cahier ni disputes.**

À Goma comme ailleurs, beaucoup de gens cotisent en groupe : chaque semaine, chacun verse la même somme
et un membre différent reçoit tout. On le gère souvent dans un cahier ou sur WhatsApp, avec des oublis
et des disputes sur qui a payé. Zunga (de *zunguka*, « tourner » en swahili) met tout ça au clair.

## Ce que fait l'appli

- **Groupes** : montant, monnaie (USD ou FC), rythme (semaine, quinzaine, mois), nombre de membres.
- **Invitation** par lien, code de 8 caractères ou QR code.
- **Ordre de passage** tiré au sort par la base (pas par le téléphone du responsable) ou choisi ensemble.
- **Cotisations** : le membre signale son paiement mobile money, le bénéficiaire ou le responsable le confirme.
- **L'anneau** : la tontine dessinée comme un cercle, l'argent avance d'une place à chaque tour.
- **Registre** que personne ne peut modifier ni effacer, même pas l'administrateur de la base.
- **Score de fiabilité** : « a payé à temps 18 fois sur 20 ».

## Comment c'est construit

| | |
|---|---|
| Site | React 19, TypeScript, Vite, React Router |
| Base | Supabase (Postgres, Auth par code e-mail) |
| Tests | Vitest, PGlite (Postgres en WebAssembly) |

Quelques choix :

- **Toute la logique d'argent est dans la base.** Les tables n'ont aucune politique d'écriture : on ne peut
  agir qu'à travers des fonctions SQL (`creer_groupe`, `demarrer_groupe`, `declarer_cotisation`,
  `traiter_cotisation`…) qui vérifient chaque droit. Un client modifié ne peut pas tricher.
- **Row Level Security** partout : on ne voit que ses groupes et les membres qu'on y croise.
- **Registre immuable** : un déclencheur refuse toute modification ou suppression du journal.
- **Tests SQL sans serveur** : `supabase/tests` charge les migrations dans PGlite avec un faux schéma `auth`
  qui imite Supabase, puis joue des scénarios en tant que différents utilisateurs (RLS comprise).
  Ils tournent en local et sur GitHub Actions, sans Docker.

## Lancer le projet

```bash
npm install
npm test            # tests SQL (PGlite) + tests du site
cp .env.example .env.local   # adresse et clé anon du projet Supabase
npm run dev         # http://localhost:5200
```

La base : appliquer `supabase/migrations` sur un projet Supabase (`supabase db push`).

## Prochaines étapes

- Rappels automatiques la veille et le jour de l'échéance (notifications push)
- Mode hors ligne
- Swahili et lingala
- Appli Android

## Licence

MIT
