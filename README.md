<div align="center">

# Ada — Assistant de Projet et d'Inventaire

**Interface spatiale holographique, discussion vocale temps réel, vision en direct et gestion d'atelier local-first.**

![React](https://img.shields.io/badge/React-19-06B6D4?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8.3-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3-0EA5E9?style=flat-square&logo=tailwindcss&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.21-0F172A?style=flat-square&logo=express&logoColor=white)
![WebSockets](https://img.shields.io/badge/WebSocket-Live_Audio_%26_Video-14B8A6?style=flat-square)
![Gemini](https://img.shields.io/badge/Google_Gemini-API-4285F4?style=flat-square&logo=google&logoColor=white)

</div>

---

## Sommaire

- [Présentation](#présentation)
- [Fonctionnalités clés](#fonctionnalités-clés)
- [Architecture technique](#architecture-technique)
- [Pile technologique](#pile-technologique)
- [Structure du projet](#structure-du-projet)
- [Démarrage rapide en local](#démarrage-rapide-en-local)
- [Variables d'environnement](#variables-denvironnement)
- [API Serveur et outils vocaux](#api-serveur-et-outils-vocaux)
- [Déploiement (Vercel vs Serveur persistant)](#déploiement-vercel-vs-serveur-persistant)
- [Stockage local et confidentialité](#stockage-local-et-confidentialité)
- [Sécurité](#sécurité)
- [Évolutions envisagées](#évolutions-envisagées)

---

## Présentation

**Ada** est une application web full-stack entièrement en **français** dédiée à la conception de projets techniques (électronique, mécanique, impression 3D, bricolage, informatique) et à la gestion de l'inventaire d'atelier.

Elle combine :
- une **interface holographique spatiale** centrée autour d'une sphère géodésique interactive ;
- une **conversation vocale bidirectionnelle en temps réel** (full-duplex avec interruption naturelle et extinction par commande vocale) ;
- une **vision caméra en direct** permettant à Ada d'observer votre espace de travail et de proposer l'ajout de pièces ;
- une **architecture local-first** qui conserve l'ensemble des projets, de l'inventaire et des photos directement dans le navigateur de l'utilisateur.

---

## Fonctionnalités clés

### 1. Planification structurée et versionnée
- Transformation d'une idée en langage naturel en **questions de clarification** puis en un **plan complet en phases** avec liste de pièces estimées.
- Révisions manuelles ou assistées par IA depuis la vue détaillée.
- **Historique complet des versions** avec prévisualisation et restauration.
- Export instantané en **Markdown** (`.md`) et **JSON** (`.json`).

### 2. Inventaire d'atelier par photo et par caméra
- Capture via **webcam** (avec mémorisation de la caméra préférée : intégrée ou externe USB) ou **import d'image**.
- Analyse visuelle structurée (nom, catégorie, quantité estimée, note) avec **validation humaine obligatoire** avant tout enregistrement.
- Recherche, filtres par catégorie et emplacement physique optionnel (boîte, tiroir, étagère), ajustement inline `- / +`, édition, suppression avec **Annuler** et stockage local des photos via `IndexedDB`.

### 3. Comparaison projet & stock
- Rapprochement automatique entre la nomenclature du projet actif et l'inventaire en trois groupes : **Disponibles**, **Insuffisantes** et **Manquantes**.
- Association manuelle possible pour affiner la correspondance.
- **Liste d'achats interactive** avec cases à cocher, ajout rapide `+X au stock`, copie et export Markdown/JSON.

### 4. Voix temps réel & Vision en direct
- Connexion audio bidirectionnelle (`16 kHz` PCM en entrée, `24 kHz` PCM en sortie) avec transcription live en français et interruption vocale naturelle (*barge-in*).
- Envoi de trames vidéo JPEG en direct (**1 FPS**) avec aperçu PiP discret, gestion du miroir selon le type de caméra et sélection persistante dans les **Paramètres**.
- Déconnexion vocale propre : Ada prononce sa phrase d'au revoir avant de couper le micro, la caméra et la session.
- **Pop-ups holographiques de validation** interactifs et modifiables (utilisables à la souris, au clavier `Entrée` / `Échap`, ou directement à la voix en disant « oui, valide » / « annule »).

### 5. Interface holographique interactive
- Sphère géodésique 3D animée à 60 FPS (`<canvas>`), cadran optique gradué, comètes orbitales et parallaxe curseur.
- **5 cartes en verre optique biseauté** (*Fichiers*, *Idées*, *Brief du projet*, *Plan du projet*, *Prochaines étapes*) **librement déplaçables par glisser-déposer**.
- Fibres optiques Bezier calculées dynamiquement à 60 FPS : elles s'étirent et changent automatiquement de face d'ancrage selon la position de chaque carte autour du cœur.
- Mémorisation automatique de la disposition personnalisée (double-clic sur un en-tête ou bouton **Replacer les cartes** pour réinitialiser).

---

## Architecture technique

```mermaid
flowchart LR
  subgraph Client["Navigateur (React 19 + Vite)"]
    UI["Interface spatiale HUD\n(Canvas 3D + Cartes déplaçables)"]
    LiveHook["useAdaLive\n(Audio PCM 16/24 kHz + Vidéo 1 FPS)"]
    LocalDB["Stockage local privé\n(localStorage + IndexedDB)"]
    UI <--> LocalDB
    UI <--> LiveHook
  end

  subgraph Server["Serveur Node.js (Express + ws)"]
    REST["Routes REST\n/api/health, /api/project/*, /api/inventory/scan"]
    WS["Pont WebSocket\n/api/live"]
    GeminiMod["src/server/gemini.ts\n(@google/genai)"]
    REST --> GeminiMod
    WS --> GeminiMod
  end

  subgraph External["Google Gemini API"]
    GenModel["Modèle texte & vision\n(gemini-helium)"]
    LiveModel["Modèle Live audio/vidéo\n(gemini-4-live · voix Zephyr)"]
  end

  UI -- "HTTP JSON" --> REST
  LiveHook <-- "WebSocket bidirectionnel" --> WS
  GeminiMod --> GenModel
  GeminiMod <-- "BidiGenerateContent (v1beta)" --> LiveModel
```

---

## Pile technologique

| Couche | Technologies |
| --- | --- |
| **Interface** | React 19, TypeScript, Tailwind CSS v4, Lucide React |
| **Rendu spatial** | HTML5 Canvas 2D (sphère 3D / particules), SVG dynamique piloté par DOM (`ResizeObserver` + `requestAnimationFrame`) |
| **Build & Tooling** | Vite 8, TypeScript (`tsc --noEmit`), `tsx` |
| **Serveur** | Node.js, Express 4, `ws` (WebSocketServer), `dotenv` |
| **IA & Multimodale** | SDK `@google/genai` (REST JSON structuré + Live API `v1beta`) |
| **Persistance** | `localStorage` (projets, inventaire, caméra, disposition) & `IndexedDB` (photos locales) |

---

## Structure du projet

```text
.
├── index.html                    # Point d'entrée HTML & métadonnées
├── metadata.json                 # Permissions frame (caméra, micro) et métadonnées
├── package.json                  # Dépendances et scripts npm
├── render.yaml                   # Configuration de déploiement Render (Blueprint gratuit)
├── server.ts                     # Serveur Express + pont WebSocket /api/live
├── tsconfig.json                 # Configuration TypeScript
├── vite.config.ts                # Configuration Vite
├── .env.example                  # Exemple de variables d'environnement (sans secret)
└── src/
    ├── App.tsx                   # Scène principale, drag-and-drop HUD, orchestration vocale & validations
    ├── index.css                 # Thème Tailwind v4, animations GPU & styles HUD
    ├── main.tsx                  # Montage React
    ├── server/
    │   └── gemini.ts             # Intégration Gemini REST + outils Live API en français
    ├── types/
    │   └── ada.ts                # Types métier (projets, phases, inventaire, comparaison)
    ├── lib/
    │   ├── api.ts                # Client HTTP vers /api/*
    │   ├── matching.ts           # Rapprochement projet/stock & exports Markdown/JSON
    │   ├── photoDb.ts            # Stockage IndexedDB des photos locales
    │   ├── storage.ts            # Persistance localStorage (workspace, brouillon, caméra, disposition HUD)
    │   └── useAdaLive.ts         # Hook full-duplex audio PCM + vidéo 1 FPS + sélection caméra
    └── components/
        ├── AdaValidationPopup.tsx # Pop-ups holographiques de validation (clic, clavier, voix)
        ├── HexBackground.tsx      # Fond hexagonal, halos volumétriques & mires optiques
        ├── HolographicSphere.tsx  # Cœur géodésique 3D animé réactif au volume audio
        ├── HudOverlayViews.tsx    # Panneaux Plan, Pièces, Fichiers, Idées, Inventaire, Paramètres
        ├── HudPanel.tsx           # Module holographique en verre optique déplaçable
        ├── LiveCameraPreview.tsx  # Aperçu caméra en direct (PiP)
        ├── PhotoScanModal.tsx     # Capture webcam / upload & validation d'inventaire
        ├── SpatialConnectors.tsx  # Fibres optiques Bezier temps réel (60 FPS)
        └── Toast.tsx              # Notifications discrètes avec action Annuler
```

---

## Démarrage rapide en local

### Prérequis

- **Node.js `>= 22`** (recommandé : `22.6+` ou `24 LTS` pour l'exécution native de TypeScript avec `node server.ts`, sinon `npx tsx server.ts`)
- Une **clé API Google Gemini** valide
- Un navigateur moderne autorisant le **micro** et la **caméra** (`http://localhost:3000` est considéré comme origine sécurisée)

### Installation

```bash
# 1. Cloner le dépôt
git clone https://github.com/<VOTRE_UTILISATEUR>/<VOTRE_DEPOT>.git
cd <VOTRE_DEPOT>

# 2. Installer les dépendances
npm install

# 3. Configurer les variables d'environnement
cp .env.example .env
# Ouvrez .env et renseignez votre GEMINI_API_KEY
```

### Scripts disponibles

| Commande | Description |
| --- | --- |
| `npm run dev` | Lance le serveur Express + Vite middleware + WebSocket `/api/live` sur le port `3000` |
| `npm run lint` | Vérifie le typage TypeScript (`tsc --noEmit`) |
| `npm run build` | Compile le frontend dans `dist/` via Vite |
| `NODE_ENV=production npm start` | Démarre le serveur de production servant `dist/`, `/api/*` et `/api/live` |

> **Astuce :** si votre version de Node.js est antérieure à `22.6`, remplacez la commande de démarrage production par `NODE_ENV=production npx tsx server.ts`.

---

## Variables d'environnement

Créez un fichier `.env` local (ignoré par Git) à partir de `.env.example` :

| Variable | Obligatoire | Description |
| --- | :---: | --- |
| `GEMINI_API_KEY` | Oui | Clé API Google Gemini utilisée **exclusivement côté serveur** |
| `PORT` | Non | Port d'écoute du serveur HTTP/WebSocket (défaut : `3000`) |
| `NODE_ENV` | Non | `production` pour servir le build statique `dist/` |
| `APP_URL` | Non | URL publique de déploiement (optionnelle, utile en référence) |

---

## API Serveur et outils vocaux

### Endpoints HTTP

| Méthode | Route | Rôle |
| --- | --- | --- |
| `GET` | `/api/health` | Vérification d'état du serveur (`{ ok: true }`) |
| `POST` | `/api/project/clarify` | Génère des questions de clarification à partir d'une idée |
| `POST` | `/api/project/plan` | Produit un plan structuré en phases et une liste de pièces |
| `POST` | `/api/project/revise` | Met à jour un projet existant selon une instruction en français |
| `POST` | `/api/inventory/scan` | Analyse une image d'atelier et retourne une liste de pièces à valider |

### Pont WebSocket temps réel

- **Route :** `WS /api/live` (ou `WSS /api/live` en production HTTPS)
- **Flux montant :** chunks audio PCM 16 kHz, trames vidéo JPEG (1 FPS), messages texte, mises à jour de contexte, réponses d'outils.
- **Flux descendant :** audio PCM 24 kHz, transcriptions entrée/sortie, interruptions, appels d'outils, statut de session.

### Outils fonctionnels appelables à la voix par Ada

| Outil | Effet |
| --- | --- |
| `ouvrir_panneau` | Ouvre un panneau (*Plan*, *Pièces*, *Fichiers*, *Idées*, *Inventaire*, *Paramètres*) |
| `creer_projet` | Propose la création d'un nouveau projet via pop-up de validation |
| `reviser_projet` | Propose une révision du projet actif via pop-up de validation |
| `ajouter_idee` | Propose l'ajout d'une idée technique |
| `cocher_prochaine_etape` | Propose de valider la prochaine tâche |
| `proposer_ajout_inventaire` | Propose d'ajouter une pièce observée à la caméra (validation humaine requise) |
| `repondre_validation` | Confirme ou annule à la voix la pop-up active |
| `scanner_inventaire` | Ouvre la fenêtre de scan photo |
| `basculer_camera_direct` | Active ou coupe la caméra en direct |
| `se_deconnecter` | Termine la session proprement après le message d'au revoir |

---

## Déploiement gratuit sur Render (Recommandé)

Le dépôt inclut un fichier **`render.yaml`** prêt à l'emploi pour déployer **Ada** intégralement (interface React + API REST + WebSocket temps réel `/api/live` en HTTPS) sur le **forfait gratuit de Render**.

### Étapes de mise en ligne

1. Poussez ce dépôt sur votre compte **GitHub**.
2. Connectez-vous sur [render.com](https://render.com) (avec votre compte GitHub).
3. Cliquez sur **New + → Blueprint** et sélectionnez votre dépôt GitHub.
4. Render détecte automatiquement `render.yaml` (`plan: free`, région `frankfurt`, santé `/api/health`).
5. Renseignez votre clé **`GEMINI_API_KEY`** lorsqu'elle vous est demandée.
6. Lancez le déploiement : votre application est accessible en **HTTPS** (indispensable pour le micro et la caméra en direct).

> **Note sur le forfait gratuit :** Render met le service en veille après **15 minutes d'inactivité**. Le premier accès après une pause prend environ **40 à 50 secondes** pour se réveiller, puis Ada répond normalement en temps réel.

### Déploiement manuel sur Render (sans Blueprint)

| Champ | Valeur |
| --- | --- |
| **Runtime** | `Node` |
| **Build Command** | `npm install --include=dev && npm run build` |
| **Start Command** | `npx tsx server.ts` |
| **Health Check Path** | `/api/health` |
| **Variables d'env.** | `NODE_ENV=production`, `NODE_VERSION=22`, `GEMINI_API_KEY=<votre_clé>` |

### Pourquoi pas Vercel ?

Les **fonctions serverless de Vercel ne prennent pas en charge les serveurs WebSocket persistants** (`ws` sur `/api/live` dans `server.ts`). La voix et la caméra en direct d'Ada nécessitent un serveur Node.js persistant compatible WebSocket :

| Plateforme | Gratuit ? | WebSocket `/api/live` | Remarque |
| --- | :---: | :---: | --- |
| **Render** | Oui | **Oui** | **Recommandé** — `render.yaml` inclus (veille après 15 min d'inactivité) |
| **Google Cloud Run** | Quota mensuel | **Oui** | Mise à zéro quand inactif, configuration plus technique |
| **Koyeb** | Oui | **Oui** | Mise à zéro quand inactif |
| **Railway / Fly.io** | Non (essai / payant) | Oui | Adapté uniquement si vous passez en offre payante |
| **Vercel (en l'état)** | Oui | **Non** | Incompatible avec le pont WebSocket `/api/live` |

---

## Stockage local et confidentialité

Ada fonctionne en mode **local-first** : aucune base de données distante ni compte utilisateur n'est requis.

- `localStorage` stocke : projets, versions, inventaire structuré, état de la liste d'achats, caméra préférée et positions personnalisées des cartes HUD.
- `IndexedDB` stocke les images associées aux pièces de l'inventaire.
- Les données restent strictement sur l'appareil/navigateur courant. Utilisez **Paramètres → Exporter JSON complet** / **Importer JSON** pour transférer ou sauvegarder votre atelier.

---

## Sécurité

- Le fichier `.gitignore` exclut automatiquement `.env*` (tout en conservant `.env.example`). **Ne commitez jamais votre clé API.**
- `GEMINI_API_KEY` est lue **uniquement** dans le code serveur (`server.ts` / `src/server/gemini.ts`) et n'est jamais exposée au navigateur.
- Les actions destructives ou l'ajout de pièces détectées par caméra passent systématiquement par une **pop-up de validation humaine**.

---

## Évolutions envisagées

- Synchronisation multi-appareils optionnelle (authentification + base de données distante)
- Support hors-ligne installable (PWA / Service Worker)
- Mode d'hébergement hybride prêt à l'emploi (`VITE_API_URL` / `VITE_WS_URL` configurables pour séparer frontend Vercel et backend WebSocket)
- Export technique avancé (nomenclatures PDF / CSV, intégration CAO)

---

## Licence

Ce projet est distribué sous licence **MIT** (vous pouvez ajouter un fichier `LICENSE` dédié si vous publiez le dépôt publiquement).
