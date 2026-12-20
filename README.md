<div align="center">

# Ada — Assistant de Projet et d'Inventaire

**Interface spatiale holographique, discussion vocale temps réel, vision en direct, terminal `ADA.SYS` multi-écrans et gestion d'atelier local-first.**

![React](https://img.shields.io/badge/React-19-06B6D4?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8.3-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3-0EA5E9?style=flat-square&logo=tailwindcss&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.21-0F172A?style=flat-square&logo=express&logoColor=white)
![WebSockets](https://img.shields.io/badge/WebSocket-Live_Audio_%26_Video-14B8A6?style=flat-square)
![Tests](https://img.shields.io/badge/Tests-17%20passants-10B981?style=flat-square)

**[📘 Consulter le Module spécialisé Atelier (`docs/MODULE_ATELIER.md`)](docs/MODULE_ATELIER.md)**

</div>

---

## Sommaire

- [Présentation](#présentation)
- [Module spécialisé Atelier](#module-spécialisé-atelier)
- [Fonctionnalités clés](#fonctionnalités-clés)
- [Architecture technique](#architecture-technique)
- [Structure du projet](#structure-du-projet)
- [Démarrage rapide en local](#démarrage-rapide-en-local)
- [Variables d'environnement](#variables-denvironnement)
- [API Serveur, sécurité et outils vocaux](#api-serveur-sécurité-et-outils-vocaux)
- [Sauvegarde complète ZIP v2](#sauvegarde-complète-zip-v2)
- [Déploiement gratuit sur Render](#déploiement-gratuit-sur-render)
- [Tests automatisés](#tests-automatisés)
- [Confidentialité et sécurité](#confidentialité-et-sécurité)

---

## Présentation

**Ada** est une application web full-stack entièrement en **français** dédiée à la conception de projets techniques (électronique, mécanique, bricolage, informatique) et à la gestion de l'inventaire d'atelier.

Elle associe :
- une **interface holographique adaptative** (mobile épuré sans cartes, moniteur de bureau avec 5 cartes déplaçables, grand écran / TV) ;
- un **terminal visuel `ADA.SYS`** affichant chaque étape en temps réel sur tous les écrans ;
- une **assistante vocale personnalisée** qui reconnaît son interlocuteur, adapte ses civilités à l'heure de la journée et pilote l'atelier en full-duplex ;
- une **vision caméra en direct** avec ajout de pièces soumis à validation humaine ;
- une **sécurité renforcée** (code d'accès personnel, jetons en mémoire, billets WebSocket à usage unique, quotas quotidiens) et une **sauvegarde ZIP intégrale vérifiée par SHA-256**.

---

## Module spécialisé Atelier

Toute la documentation opérationnelle pour utiliser Ada au quotidien dans un atelier physique est regroupée dans un guide dédié :

**[➡️ Ouvrir `docs/MODULE_ATELIER.md`](docs/MODULE_ATELIER.md)**

Ce module couvre :
- l'affichage multi-écrans (**téléphone**, **moniteur**, **TV murale**) ;
- la lecture des codes couleur du terminal **`ADA.SYS`** ;
- le réglage d'un **microphone externe** (BM-800, carte son V8) et des traitements audio ;
- la **caméra d'établi** et l'inventaire photo par emplacements ;
- la **reconnaissance personnelle et les civilités** d'Ada ;
- la routine de **sauvegarde/restauration ZIP v2** ;
- le **dépannage Render** et les vérifications de sécurité.

---

## Fonctionnalités clés

### 1. Planification structurée et versionnée
- Clarification automatique d'une idée puis génération d'un **plan complet en phases** avec nomenclature estimée.
- Révisions manuelles ou assistées par IA, **historique complet des versions** et restauration.
- Export instantané en **Markdown** (`.md`) et **JSON** (`.json`).

### 2. Inventaire d'atelier & comparaison au stock
- Capture via **webcam / caméra USB** ou **import d'image** avec **validation humaine obligatoire**.
- Rapprochement automatique projet / stock (*Disponibles*, *Insuffisantes*, *Manquantes*) avec normalisation unifiée (ex. `10kΩ` ↔ `10k ohm`).
- Liste d'achats interactive, ajout rapide au stock, emplacements physiques et stockage des photos dans `IndexedDB`.

### 3. Voix temps réel (`AudioWorklet`) & Vision en direct
- Audio bidirectionnel (`16 kHz` PCM en entrée via **`AudioWorkletNode`** avec repli automatique, `24 kHz` PCM en sortie) et interruption naturelle.
- **Sélecteur de microphone** mémorisé, réglages persistants (*écho*, *réduction du bruit*, *gain automatique*), indicateur de niveau micro en direct.
- Contrôle de congestion WebSocket (`bufferedAmount`), reconnexion automatique limitée à **2 tentatives** et aperçu caméra PiP (1 FPS).

### 4. Identité, civilités naturelles et mémoire transparente
- **Profil utilisateur** (`displayName`, `salutation`, registre relationnel) modifiable dans les paramètres ou directement à la voix via `mettre_a_jour_profil`.
- **Salutations contextuelles** selon l'heure (*Bonjour*, *Bon après-midi*, *Bonsoir*) et formules de politesse variées.
- **Mémoire structurée validée** (décisions, préférences, contraintes, priorités, rappels) éditable et activable note par note.
- **Fenêtre conversationnelle honnête** : les échanges anciens exclus de la fenêtre transmise ne sont jamais présentés comme résumés, et un **aperçu exact du contexte** est inspectable dans les paramètres.

### 5. Terminal visuel `ADA.SYS` universel (Mobile, Moniteur, TV)
- Bandeau compact centré sous l'en-tête sur **mobile et tablette**.
- Console fixe en haut à gauche sur **moniteur** avec mise à l'échelle automatique pour **grands écrans / TV** (`≥ 1536px`).
- Mode replié affichant les 3 dernières opérations horodatées, dépliable jusqu'à 24 entrées avec bouton de purge.

### 6. Interface holographique interactive
- Sphère géodésique 3D animée à 60 FPS (`<canvas>`) réactive au volume audio.
- Sur desktop/TV : **5 cartes en verre optique biseauté** librement déplaçables et reliées par fibres optiques Bezier calculées en temps réel.
- Sur mobile : **vue pure sans cartes** centrée sur la sphère tactile.

---

## Architecture technique

```mermaid
flowchart LR
  subgraph Client["Navigateur (React 19 + Vite)"]
    UI["HUD universel\n(Sphère 3D + Terminal ADA.SYS + Cartes desktop)"]
    AuthUI["AuthGate\n(Jeton Bearer en mémoire uniquement)"]
    LiveHook["useAdaLive\n(AudioWorklet PCM 16/24 kHz + Vidéo 1 FPS)"]
    Backup["Backup ZIP v2\n(JSZip + SHA-256)"]
    LocalDB["Stockage local\n(localStorage + IndexedDB)"]
    UI <--> LocalDB
    UI <--> LiveHook
    UI <--> Backup
    AuthUI --> UI
  end

  subgraph Server["Serveur Node.js (Express + ws)"]
    Sec["src/server/security.ts\n(Auth scrypt, Origin, RateLimit, Tickets WS, Quota)"]
    REST["Routes REST protégées\n/api/auth/*, /api/live/token, /api/project/*, /api/inventory/scan"]
    WS["Pont WebSocket sécurisé\n/api/live?token=..."]
    GeminiMod["src/server/gemini.ts\n(@google/genai)"]
    REST --> Sec
    WS --> Sec
    REST --> GeminiMod
    WS --> GeminiMod
  end

  subgraph External["Google Gemini API"]
    GenModel["Modèle texte & vision\n(gemini-helium)"]
    LiveModel["Modèle Live audio/vidéo\n(gemini-4-live)"]
  end

  UI -- "HTTP JSON + Bearer" --> REST
  LiveHook <-- "WebSocket (ticket usage unique)" --> WS
  GeminiMod --> GenModel
  GeminiMod <-- "BidiGenerateContent (v1beta)" --> LiveModel
```

---

## Structure du projet

```text
.
├── docs/
│   └── MODULE_ATELIER.md           # Guide spécialisé d'exploitation en atelier
├── public/
│   └── audio-pcm-processor.js      # AudioWorkletProcessor PCM 16 kHz
├── tests/
│   ├── matching.test.ts            # Tests rapprochement stock & exports Markdown
│   ├── memory.test.ts              # Tests mémoire, civilités & profil utilisateur
│   └── security.test.ts            # Tests scrypt, Origin, rate limit, tickets & quotas
├── index.html                      # Point d'entrée HTML & métadonnées
├── metadata.json                   # Permissions frame (caméra, micro)
├── package.json                    # Dépendances et scripts npm (dont npm test)
├── render.yaml                     # Blueprint de déploiement gratuit Render
├── server.ts                       # Express + sécurité + pont WebSocket /api/live
├── .env.example                    # Variables d'environnement documentées (sans secret)
└── src/
    ├── App.tsx                     # Orchestration HUD, voix, profil, validations & logs
    ├── index.css                   # Thème Tailwind v4, animations GPU & styles HUD
    ├── server/
    │   ├── gemini.ts               # Intégration Gemini REST + outils Live API
    │   └── security.ts             # Hachage scrypt, sessions, Origin, quotas & tickets
    ├── types/
    │   └── ada.ts                  # Types métier (projets, mémoire, audio, profil)
    ├── lib/
    │   ├── api.ts                  # Client HTTP (jeton Bearer uniquement en mémoire)
    │   ├── backup.ts               # Export/restauration ZIP v2 + manifeste SHA-256
    │   ├── matching.ts             # Rapprochement projet/stock & exports Markdown
    │   ├── photoDb.ts              # IndexedDB transactionnel pour les photos locales
    │   ├── storage.ts              # Persistance localStorage (workspace, mémoire, profil, audio)
    │   └── useAdaLive.ts           # Hook full-duplex AudioWorklet, reconnexion & vidéo 1 FPS
    └── components/
        ├── AdaValidationPopup.tsx  # Pop-ups holographiques de validation (clic, clavier, voix)
        ├── AuthGate.tsx            # Écran de création / déverrouillage du code d'accès
        ├── HexBackground.tsx       # Fond hexagonal & halos volumétriques
        ├── HolographicSphere.tsx   # Cœur géodésique 3D réactif au son
        ├── HudOverlayViews.tsx     # Panneaux Plan, Pièces, Fichiers, Idées, Inventaire, Paramètres
        ├── HudPanel.tsx            # Carte en verre optique déplaçable (desktop/TV)
        ├── HudTerminal.tsx         # Terminal visuel ADA.SYS universel (mobile, moniteur, TV)
        ├── LiveCameraPreview.tsx   # Aperçu caméra en direct (PiP)
        ├── PhotoScanModal.tsx      # Capture webcam / upload & validation d'inventaire
        ├── SpatialConnectors.tsx   # Fibres optiques Bezier temps réel (60 FPS)
        └── Toast.tsx               # Notifications discrètes avec action Annuler
```

---

## Démarrage rapide en local

### Prérequis

- **Node.js `>= 22`**
- Une **clé API Google Gemini** valide
- Un navigateur moderne autorisant le **micro** et la **caméra**

### Installation et commandes

```bash
git clone https://github.com/Gnzikoune/ada-assistant-jarvis-like.git
cd ada-assistant-jarvis-like
npm install
cp .env.example .env
# Renseignez GEMINI_API_KEY dans .env
```

| Commande | Description |
| --- | --- |
| `npm run dev` | Lance Express + Vite middleware + WebSocket `/api/live` sur le port `3000` |
| `npm test` | Exécute les **17 tests automatisés** (`node:test` via `tsx`) |
| `npm run lint` | Vérifie le typage TypeScript (`tsc --noEmit`) |
| `npm run build` | Compile le frontend dans `dist/` via Vite |
| `NODE_ENV=production npx tsx server.ts` | Démarre le serveur en mode production |

---

## Variables d'environnement

| Variable | Obligatoire | Défaut | Explication simple |
| --- | :---: | :---: | --- |
| `GEMINI_API_KEY` | **Oui** | — | Clé API Google Gemini utilisée **exclusivement côté serveur** |
| `ADA_ACCESS_PASSCODE` | Recommandé | *(setup unique)* | **Mot de passe personnel** que vous inventez (6 caractères min.) pour verrouiller Ada sur Internet |
| `ADA_DAILY_REQUEST_LIMIT` | Non | `150` | Nombre maximal de requêtes / sessions vocales autorisées par jour |
| `ADA_ALLOWED_ORIGINS` | Non | *(vide)* | Liste optionnelle d'adresses web externes autorisées (séparées par des virgules). **Laissez vide** tant que vous utilisez simplement l'URL fournie par Render |
| `PORT` | Non | `3000` | Port d'écoute HTTP/WebSocket |
| `NODE_ENV` | Non | `development` | `production` pour servir le build statique `dist/` |

---

## API Serveur, sécurité et outils vocaux

### Endpoints HTTP

| Méthode | Route | Accès | Rôle |
| --- | --- | :---: | --- |
| `GET` | `/api/health` | Public | Sonde de santé (`{ ok: true }`) |
| `GET` | `/api/auth/status` | Public | État du verrouillage (`needsSetup`, `envManaged`, quota) |
| `POST` | `/api/auth/setup` | Public (1 fois) | Initialisation unique du code d'accès si `ADA_ACCESS_PASSCODE` absent |
| `POST` | `/api/auth/login` | Public (limité) | Vérification du code d'accès et émission d'un jeton Bearer |
| `POST` | `/api/auth/logout` | Protégé | Révocation de la session active |
| `POST` | `/api/live/token` | Protégé | Émission d'un **ticket WebSocket à usage unique** (45 s) |
| `POST` | `/api/project/clarify` | Protégé | Questions de clarification à partir d'une idée |
| `POST` | `/api/project/plan` | Protégé | Génération d'un plan structuré en phases + pièces |
| `POST` | `/api/project/revise` | Protégé | Révision versionnée d'un projet existant |
| `POST` | `/api/inventory/scan` | Protégé | Analyse photo d'atelier (validation humaine requise) |

### Outils vocaux d'Ada (`gemini-4-live`)

| Outil | Effet |
| --- | --- |
| `ouvrir_panneau` | Ouvre *Plan*, *Pièces*, *Fichiers*, *Idées*, *Inventaire* ou *Paramètres* |
| `creer_projet` | Propose la création d'un nouveau projet (pop-up de validation) |
| `reviser_projet` | Propose une révision du projet actif (pop-up de validation) |
| `ajouter_idee` | Propose l'ajout d'une idée technique |
| `cocher_prochaine_etape` | Propose de valider la prochaine tâche |
| `proposer_ajout_inventaire` | Propose d'ajouter une pièce observée à la caméra |
| `memoriser_info` | Propose d'enregistrer une note durable dans la mémoire structurée |
| `mettre_a_jour_profil` | Retient le prénom, la formule d'adresse et le registre de civilité |
| `repondre_validation` | Confirme ou annule à la voix la pop-up active |
| `scanner_inventaire` | Ouvre la fenêtre de scan photo |
| `basculer_camera_direct` | Active ou coupe la caméra en direct |
| `se_deconnecter` | Coupe proprement la session après la formule de congé |

---

## Sauvegarde complète ZIP v2

Accessible via **Paramètres → Sauvegarde complète (ZIP)** :
- Contient `manifest.json` (format v2 + empreintes **SHA-256**), `workspace.json`, `conversation.json`, `memory.json`, `preferences.json` (disposition HUD, caméra, micro, réglages audio, profil utilisateur) et toutes les images `IndexedDB` dans `photos/`.
- Restauration transactionnelle avec contrôle d'intégrité avant écriture et retour arrière automatique en cas d'erreur.
- Compatibilité ascendante avec les anciens exports `.json`.

---

## Déploiement gratuit sur Render

Le dépôt inclut **`render.yaml`** (`plan: free`, région `frankfurt`, santé `/api/health`).

1. Poussez ce dépôt sur **GitHub** (vérifiez dans **Settings** que le dépôt est bien *Private* si vous le souhaitez).
2. Sur [render.com](https://render.com), choisissez **New + → Blueprint** et sélectionnez le dépôt.
3. Renseignez **`GEMINI_API_KEY`** et **`ADA_ACCESS_PASSCODE`** (mot de passe de votre choix). Laissez `ADA_ALLOWED_ORIGINS` vide sauf si vous ajoutez un domaine externe.
4. Sur le forfait gratuit, Render met le service en veille après 15 minutes d'inactivité (réveil ~45 s au premier accès).

> **Pourquoi pas Vercel ?** Les fonctions serverless ne maintiennent pas de pont WebSocket persistant (`ws` sur `/api/live`).

---

## Tests automatisés

```bash
npm test
```

Couvre actuellement **17 vérifications** :
- `tests/matching.test.ts` : normalisation (accents, `10kΩ` ↔ `10k ohm`), correspondance de stock, déliage manuel `__NONE__`, exports Markdown.
- `tests/memory.test.ts` : transparence des échanges omis, troncature, mémoire structurée active, salutations selon l'heure et contexte profil.
- `tests/security.test.ts` : hachage `scrypt`, validation `Origin` / `ADA_ALLOWED_ORIGINS`, limitation de débit, tickets WebSocket à usage unique, plafonds de quota et révocation de session.

---

## Confidentialité et sécurité

- `.gitignore` exclut `.env*` (tout en conservant `.env.example`). **Ne commitez jamais de secret.**
- `GEMINI_API_KEY` et `ADA_ACCESS_PASSCODE` restent strictement côté serveur.
- Le jeton de session Bearer vit **uniquement en mémoire JavaScript** (jamais dans `localStorage` ni `sessionStorage`).
- Les actions sensibles et l'ajout de pièces ou notes durables passent par une **validation humaine explicite**.

---

## Licence

Distribué sous licence **MIT**.
