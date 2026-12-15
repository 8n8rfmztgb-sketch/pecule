# Mettre Pécule en ligne (≈ 20 minutes, gratuit)

Trois niveaux possibles — choisis celui qui te convient :

| Niveau | Ce que tu obtiens | Étapes |
|---|---|---|
| **A. Local** | Application complète, données sur ton iPhone uniquement | 0 + 3 + 5 |
| **B. Cloud** | + compte sécurisé, sauvegarde, synchronisation entre appareils | 0 → 3 + 5 |
| **C. Complet** | + notifications push application fermée, coach IA facultatif | 0 → 5 |

---

## 0. Prérequis

- Un ordinateur avec **Node.js 20 ou plus récent** (https://nodejs.org).
- Un compte **GitHub** (gratuit) et un compte **Netlify** (gratuit).
- Pour le niveau B/C : un compte **Supabase** (gratuit).

Dans un terminal, depuis le dossier du projet :

```bash
npm install
npm test        # doit afficher : 34 passed
npm run dev     # aperçu sur http://localhost:5173
```

---

## 1. Créer la base de données Supabase (niveaux B et C)

1. Sur https://supabase.com : **New project**. Région conseillée : *West EU (Paris)* ou *Central EU (Frankfurt)*. Note le mot de passe de la base.
2. Menu **SQL Editor › New query** : colle tout le contenu de `supabase/schema.sql`, puis **Run**. Cela crée les tables, les politiques de sécurité (RLS) et le stockage privé des justificatifs.
3. Menu **Authentication › Sign In / Providers** : vérifie que **Email** est activé (« Confirm email » peut rester actif).
4. Menu **Authentication › URL Configuration** (à compléter après l'étape 3, une fois l'adresse Netlify connue) :
   - **Site URL** : `https://ton-site.netlify.app`
   - **Redirect URLs** : ajoute `https://ton-site.netlify.app/**`
5. Menu **Project Settings › API** (ou **API Keys**) : note
   - `Project URL` → servira pour `VITE_SUPABASE_URL` et `SUPABASE_URL`
   - clé **anon / publishable** → `VITE_SUPABASE_ANON_KEY` (publique, protégée par RLS)
   - clé **service_role / secret** → `SUPABASE_SERVICE_ROLE_KEY` (**SECRÈTE** : uniquement dans Netlify, jamais dans le code ni préfixée par `VITE_`)

> Supabase met en pause les projets gratuits sans activité pendant une semaine. La tâche planifiée des notifications (étape 4) lit la base toutes les heures, ce qui maintient le projet actif. Les données d'un projet en pause ne sont pas perdues : il se réactive depuis le tableau de bord Supabase.

---

## 2. Générer les clés de notification (niveau C)

```bash
npm run vapid
```

Tu obtiens une **Public Key** et une **Private Key**. La clé publique va dans `VITE_VAPID_PUBLIC_KEY` **et** `VAPID_PUBLIC_KEY` ; la clé privée uniquement dans `VAPID_PRIVATE_KEY` (secrète).

---

## 3. Déployer sur Netlify

Les fonctions serveur (notifications, IA, suppression de compte) exigent un déploiement **depuis GitHub** ou **via la ligne de commande** — le simple glisser-déposer d'un dossier ne les déploie pas.

### Option recommandée : GitHub

1. Crée un dépôt **privé** sur GitHub et envoie-y le projet :
   ```bash
   git init && git add . && git commit -m "Pécule"
   git branch -M main
   git remote add origin https://github.com/<toi>/pecule.git
   git push -u origin main
   ```
2. Sur https://app.netlify.com : **Add new site › Import an existing project › GitHub**, choisis le dépôt. Les réglages sont lus automatiquement depuis `netlify.toml` (commande `npm run build`, dossier `dist`, fonctions `netlify/functions`).
3. **Site configuration › Environment variables** — ajoute :

| Variable | Valeur | Niveau |
|---|---|---|
| `VITE_SUPABASE_URL` | URL du projet Supabase | B, C |
| `VITE_SUPABASE_ANON_KEY` | clé anon/publishable | B, C |
| `SUPABASE_URL` | URL du projet Supabase | C |
| `SUPABASE_SERVICE_ROLE_KEY` | clé service_role (**secrète**) | C |
| `VITE_VAPID_PUBLIC_KEY` | clé publique VAPID | C |
| `VAPID_PUBLIC_KEY` | clé publique VAPID | C |
| `VAPID_PRIVATE_KEY` | clé privée VAPID (**secrète**) | C |
| `VAPID_SUBJECT` | `mailto:ton@email.fr` | C |
| `ANTHROPIC_API_KEY` | clé API Anthropic (**secrète**, facultative, payante à l'usage) | facultatif |
| `AI_MODEL` | `claude-haiku-5-5` (facultatif) | facultatif |

4. **Deploys › Trigger deploy › Deploy site** pour reconstruire avec ces variables (les variables `VITE_…` sont intégrées au moment du build).
5. Reviens à l'étape 1.4 pour renseigner l'adresse du site dans Supabase.

### Alternative : ligne de commande

```bash
npx netlify-cli login
npx netlify-cli init            # crée le site
npx netlify-cli env:set VITE_SUPABASE_URL "https://xxxx.supabase.co"
# … répéter pour chaque variable du tableau …
npx netlify-cli deploy --build --prod
```

### Niveau A (local uniquement)

Sans aucune variable, le site fonctionne en mode local : les données restent dans Safari sur ton iPhone. Pense alors à exporter régulièrement une sauvegarde (Réglages › Mes données).

---

## 4. Vérifier les notifications (niveau C)

1. Netlify › **Logs › Functions** : la fonction `push-cron` doit apparaître comme **Scheduled** (exécution chaque heure, en heure UTC ; l'application convertit dans ton fuseau horaire).
2. Sur l'iPhone, une fois l'application installée (étape 5) : **Menu › Notifications › Activer**, puis **Tester**. Une notification doit arriver en quelques secondes.
3. Tu peux déclencher la tâche manuellement depuis Netlify (bouton **Run now** de la fonction planifiée) pour vérifier les alertes réelles.

---

## 5. Installer sur l'iPhone

1. Ouvre l'adresse du site dans **Safari** (obligatoire : les autres navigateurs iOS ne permettent pas l'installation avec notifications).
2. Touche **Partager** (carré avec flèche) › **Sur l'écran d'accueil** › **Ajouter**.
3. Lance **Pécule** depuis son icône : plein écran, écran de lancement, fonctionnement hors connexion.
4. Crée ton compte (Menu › compte) puis active les notifications.

### Limitations iOS à connaître (applications web)

- Notifications push : **iOS 16.4 minimum**, et uniquement depuis l'application **installée** sur l'écran d'accueil.
- L'autorisation doit être demandée par un geste de l'utilisateur (bouton « Activer »), jamais automatiquement.
- Pas de notification programmée « hors ligne » par l'appareil : elles sont calculées et envoyées par le serveur (une fois par heure), d'où un délai possible.
- Les modes Concentration / Économie d'énergie peuvent retarder ou masquer les notifications.
- Supprimer l'icône de l'écran d'accueil efface l'abonnement aux notifications et les données locales (d'où l'intérêt du compte cloud).
- Pas de Face ID pour une application web : un code à 4 chiffres est proposé (Réglages › Sécurité).
- Les vibrations (retours haptiques) ne sont pas prises en charge par Safari.

---

## Sécurité — récapitulatif

- Aucune clé secrète dans le code ni dans le navigateur : seules l'URL Supabase, la clé *anon* et la clé VAPID **publique** sont exposées (prévu pour).
- Row Level Security : chaque utilisateur ne peut lire/écrire que ses propres lignes ; le journal des notifications et le quota IA ne sont accessibles qu'au serveur.
- En-têtes HTTP stricts (CSP, HSTS, X-Frame-Options) définis dans `netlify.toml`.
- RGPD : export complet (JSON/CSV), restauration, suppression du compte et de toutes les données (fonction `delete-account`), données hébergées dans l'UE si tu choisis une région européenne.
- Coach IA facultatif : n'envoie qu'un résumé chiffré (aucun libellé d'opération, aucun nom de compte), limité à 40 questions par jour.

## Dépannage

| Symptôme | Solution |
|---|---|
| « Serveur de notifications non configuré » | Variables `VITE_VAPID_PUBLIC_KEY`/`VITE_SUPABASE_*` absentes au moment du build → relancer un déploiement. |
| Le lien de connexion par e-mail renvoie vers localhost | Corriger **Site URL** et **Redirect URLs** dans Supabase (étape 1.4). |
| « Synchronisation impossible » | Vérifier que `schema.sql` a bien été exécuté (table `user_data`). |
| Pas de notification de test | Vérifier `VAPID_*` et `SUPABASE_SERVICE_ROLE_KEY` dans Netlify, puis les journaux de la fonction `push-test`. |
| Coach IA indisponible | `ANTHROPIC_API_KEY` absente : le coach local reste pleinement fonctionnel. |
