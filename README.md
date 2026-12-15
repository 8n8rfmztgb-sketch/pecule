# Pécule — finances personnelles

Application web progressive (PWA) de gestion financière personnelle, pensée d'abord pour l'iPhone : installable sur l'écran d'accueil, utilisable hors connexion, synchronisée entre appareils et capable d'envoyer de vraies notifications push.

> Guide pas à pas de mise en ligne : **[DEPLOIEMENT.md](./DEPLOIEMENT.md)**

---

## Ce qui fonctionne immédiatement (sans aucune configuration)

Dès `npm run dev` ou un simple déploiement statique, l'application est **entièrement fonctionnelle en mode local** : les données sont enregistrées dans le navigateur (IndexedDB), sans compte ni serveur.

| Domaine | Fonctionnalités |
|---|---|
| **Tableau de bord** | Solde disponible, revenus et dépenses du mois, reste à vivre, budget par jour, épargne totale, patrimoine net, taux d'épargne, prévision de fin de mois, comparaison avec le mois précédent à date équivalente, score de santé financière expliqué (5 critères), graphique interactif (30 j / 3 mois / 1 an / prévision), prochaines échéances, dernières opérations, accès rapides. |
| **Revenus** | Sources multiples (salaire, ARE, aides, revenus pro, exceptionnels, remboursements, cadeaux…), revenus récurrents avec date de versement et date de fin, **distinction reçu / prévisionnel** (confirmation de réception). |
| **Dépenses** | Ajout en quelques secondes (montant, date, catégorie, sous-catégorie, compte, moyen de paiement, description, photo du justificatif, récurrent/exceptionnel), ajouts rapides en un geste, recherche intelligente (`resto`, `15`, `>50`, `mars`…), filtres, modification, suppression avec annulation, glisser pour supprimer, catégories personnalisées. |
| **Budgets** | Budget mensuel par catégorie ou sous-catégorie (ex. Sport › Padel), montant utilisé/restant, %, rythme de consommation (repère « rythme régulier »), projection et risque de dépassement, montant par jour, états maîtrisé / à surveiller / dépassé, report du budget non utilisé, **répartition conseillée** adaptée à la situation (sans loyer, revenus temporaires…). |
| **Épargne et objectifs** | Cartes d'objectifs animées, montant visé/épargné/restant, date souhaitée et estimée, versement mensuel nécessaire, simulations interactives, versements et retraits **comptés comme des transferts** (jamais comme des dépenses), célébration à l'atteinte. |
| **Assistant** | Mascotte originale animée (expressions selon ta situation), tête flottante qui propose des conseils, page Assistant avec les cartes de tes dépenses du mois autour du personnage, fiche détaillée par catégorie (par commerçant) et plafond hebdomadaire à « glisser pour fixer », conseiller de virement (LEP/livret le plus avantageux, plafonds). |
| **Coach** | Conseils chiffrés générés localement (rythme des budgets, économies possibles, prélèvements à venir, risque de découvert, fin des allocations, accélération des objectifs, dépenses inhabituelles, abonnements oubliés ou détectés…), discussion en langage naturel (questions-réponses locales), bilans hebdomadaire et mensuel. |
| **Statistiques** | Donut cliquable par catégorie (détail par sous-catégorie et tendance 6 mois), revenus vs dépenses sur 12 mois, épargne et patrimoine, calendrier des dépenses (cliquable), moyenne quotidienne, top dépenses, comparaison annuelle, prévision du patrimoine sur 12 mois tenant compte de la fin des revenus. |
| **Abonnements** | Prix, coût annuel, prochain prélèvement, fréquence, moyen de paiement, historique, rappel avant renouvellement, abonnements potentiellement oubliés, **détection automatique** des dépenses mensuelles répétées, résiliation en un geste. |
| **Calendrier financier** | Revenus, prélèvements, abonnements et échéances d'objectifs sur un calendrier mensuel. |
| **Simulateur** | Achat, baisse de revenus, épargne sur 1 à 10 ans (intérêts), voiture (comptant vs crédit), nouveau crédit (mensualité, coût, endettement, amortissement), nouveau salaire, autonomie financière. Aucune simulation ne modifie les données. |
| **Comptes** | Compte courant, Livret A, autres livrets, néobanque, espèces, placements, crédits ; transferts sans fausser les statistiques ; ajustement de solde ; **import CSV** (formats bancaires français, Revolut, débit/crédit, encodage ANSI) avec catégorisation automatique et **détection des doublons**. |
| **Ajouts récents** | Frise du mois en haut de l’accueil (jours 1·5·10·15·20·25·Fin, jauge vert→orange→rouge), mode « mois serré » (auto/activé/désactivé, budgets réduits + défi), liste des produits d’épargne à cocher (Livret A, LDDS, LEP, PEL, assurance-vie, PEA, PER…), suivi des remboursements, dates clés dans l’assistant, arrondi suggéré dans le bilan de la semaine, comparateur « il y a 3 mois », journal mensuel + bilan de l’année animé, paliers d’épargne fêtés par la mascotte, coût en temps des achats impulsifs, bulle de l’assistant déplaçable (bord gauche/droit, hauteur réglable, masquable). |
| **Gamification** (facultative) | Défis (journées sans dépense, semaine plafonnée, épargne du mois, pause restaurant), série et records, badges, confettis. |
| **Notifications** | Centre de notifications avec historique, alertes calculées dans l'application, réglages complets (types, heures calmes, heure des rappels, seuils, fréquence). |
| **Confidentialité** | Mode discret (montants masqués), code de verrouillage à 4 chiffres, export JSON complet, restauration, export CSV, effacement des données. |
| **Expérience** | 5 styles au choix (Aurore, Clair minimal, Néo-brutal pop, Émeraude premium, Pastel ludique), thème clair / sombre / automatique, 6 couleurs d'accent, animations Framer Motion, feuilles modales glissables, écrans vides soignés, états de chargement, confirmations, mode hors connexion (service worker). |

## Ce qui nécessite une configuration externe (gratuite)

| Fonctionnalité | Nécessite |
|---|---|
| Compte sécurisé, sauvegarde cloud, synchronisation entre appareils, justificatifs dans le cloud, suppression de compte | Projet **Supabase** (offre gratuite) |
| **Notifications push** application fermée | Supabase + clés **VAPID** + déploiement sur **Netlify** (fonction planifiée) |
| Coach **IA avancée** (facultatif) | Clé API **Anthropic** côté serveur (payante, à l'usage) |
| Connexion bancaire automatique | **Non intégrée** : architecture prête (`src/lib/bank.ts`), à brancher sur un agrégateur DSP2. L'application l'indique clairement. |

## Architecture

```
Navigateur (PWA)                              Serveur
┌──────────────────────────────┐              ┌─────────────────────────────┐
│ React 19 + TypeScript        │  HTTPS/RLS   │ Supabase                    │
│ Zustand (état) ── IndexedDB  │◄────────────►│  auth · user_data (jsonb)   │
│ Moteur financier (pur TS)    │              │  push_subscriptions         │
│ Coach local · alertes        │              │  notification_log · storage │
│ Service worker (Workbox)     │              └──────────────▲──────────────┘
│  ├ cache hors connexion      │                             │ service_role
│  └ réception push            │◄── Web Push ── ┌────────────┴────────────────┐
└──────────────────────────────┘                │ Netlify Functions           │
                                                 │  push-cron (chaque heure)   │
                                                 │  push-test · coach (IA)     │
                                                 │  delete-account (RGPD)      │
                                                 └─────────────────────────────┘
```

- **Local d'abord** : toutes les écritures vont dans IndexedDB ; la synchronisation fusionne entité par entité (la modification la plus récente gagne, suppressions propagées par « tombstones »). Rien n'est perdu hors connexion.
- **Un seul moteur de calcul** (`src/lib/finance.ts`, `coach.ts`, `alerts.ts`) : il est utilisé par l'application *et* par la fonction serveur qui envoie les notifications, ce qui garantit des chiffres identiques partout.
- **Exactitude des calculs** : sommes en centimes, dates locales sans fuseau, gestion des fins de mois (31 → 28/30), soldes de référence horodatés (les opérations antérieures à la saisie du solde ne sont pas comptées deux fois), transferts exclus des dépenses, remboursements de crédit réduisant la dette.
- **Sécurité** : Row Level Security sur toutes les tables, bucket de justificatifs privé, clés secrètes uniquement dans les variables d'environnement Netlify, en-têtes CSP/HSTS stricts, résumé anonymisé envoyé à l'IA facultative, limitation de débit.

## Structure

```
src/
  lib/            moteur financier, coach, alertes, CSV, fusion, store, sync, push
  components/     design system (ui.tsx), saisie, navigation, graphiques
  pages/          écrans (Dashboard, Transactions, Budgets, Goals, Coach, Stats…)
  sw.ts           service worker (hors connexion + push)
netlify/functions push-cron, push-test, coach, delete-account
supabase/         schema.sql (tables + RLS + stockage)
tests/            tests unitaires du moteur financier (Vitest)
public/           manifeste, icônes, écrans de lancement iPhone
```

## Développement

```bash
npm install
npm run dev        # http://localhost:5173 (mode local, sans configuration)
npm test           # 34 tests du moteur de calcul
npm run build      # build de production dans dist/
```

Pour tester avec Supabase en local : copie `.env.example` en `.env` et renseigne les trois variables `VITE_…`.

## Démarrage

Chaque nouvel utilisateur démarre à zéro : aucune dépense, charge, budget ni objectif prérempli. L'accueil propose une carte « Bien démarrer » (revenus, charges fixes, budget, objectif, produits d'épargne, première dépense).

---

*Les conseils fournis par l'application sont indicatifs et ne constituent pas un conseil financier ou en investissement.*
