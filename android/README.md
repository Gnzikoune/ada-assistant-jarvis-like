# Astra — Application Android native (Kotlin)

Ce dossier contient le projet Android natif **Astra** écrit en **Kotlin**, **Jetpack Compose**, **Material 3** et **OkHttp**, connecté au même serveur sécurisé que la version web (`server.ts` / Render).

## Fonctionnalités incluses
- **Authentification** par code d'accès personnel (`GET /api/auth/status`, `POST /api/auth/setup`, `POST /api/auth/login`, `POST /api/auth/logout`). Jeton conservé uniquement en mémoire vive.
- **Voix temps réel native** (`AudioRecord` 16 kHz PCM16 avec annulation d'écho / réduction de bruit matériels + `AudioTrack` 24 kHz PCM16 avec interruption instantanée) via WebSocket sécurisé (`WSS /api/live`), heartbeat `ping` 25 s et délai maximal de 18 s pour les données mobiles.
- **Projets d'atelier** : création assistée par Astra (`/api/project/clarify` + `/api/project/plan`), suivi des tâches et stockage local privé (`SharedPreferences`).
- **Inventaire photo** : capture caméra native + analyse (`/api/inventory/scan`) avec validation humaine avant ajout au stock.
- **Interface Afro-tech** : noyau central animé intégrant le portrait Pierre de Mbigou (`res/drawable/astra_mbigou.jpg`).

## Ouvrir et compiler dans Android Studio
1. Installez **Android Studio** (version récente avec Android SDK 35 et JDK 17).
2. Ouvrez le dossier `android/` depuis **File → Open**.
3. Laissez **Gradle Sync** télécharger les dépendances (si besoin, créez le wrapper via **Terminal → `gradle wrapper`** ou laissez Android Studio le générer).
4. Dans `app/build.gradle.kts`, vérifiez `DEFAULT_SERVER_URL` (modifiable aussi directement dans l'onglet **Réglages** ou sur l'écran de connexion).
5. Connectez un téléphone Android (débogage USB activé) et cliquez sur **Run ▶**, ou utilisez **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
