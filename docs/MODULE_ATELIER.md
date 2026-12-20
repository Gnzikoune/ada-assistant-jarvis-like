# Module spécialisé — Guide d’exploitation en atelier

Ce guide pratique décrit l’utilisation quotidienne d’**Ada** sur un **téléphone**, un **moniteur de bureau** ou un **écran TV mural**, ainsi que les réglages audio, caméra, mémoire et sauvegarde recommandés pour un atelier technique.

---

## 1. Ergonomie multi-écrans (Mobile, Moniteur, TV)

Ada adapte automatiquement son affichage à la taille de l’écran :

| Support | Affichage principal | Terminal `ADA.SYS` | Navigation |
| --- | --- | --- | --- |
| **Téléphone / tablette** (`< 1024px`) | Vue épurée **sans cartes** centrée sur la sphère interactive + sous-titres discrets | Bandeau compact centré sous l’en-tête (dépliable au toucher) | Paramètres en haut à gauche, Projets en haut à droite, capsule vocale en bas |
| **PC / Moniteur** (`1024px – 1535px`) | **Constellation de 5 cartes** déplaçables reliées par fibres optiques | Console fixe en haut à gauche (`300–332px`) | Glisser-déposer libre sur chaque carte (double-clic pour replacer) |
| **Grand écran / TV** (`≥ 1536px`) | Constellation large haute lisibilité | Console élargie (`420px`) et typographie renforcée | Idéal en mode plein écran (`F11`) à distance d’établi |

> **Astuce TV / atelier :** utilisez un navigateur en mode plein écran (`F11`) pour supprimer les barres du navigateur et laisser Ada afficher clairement le plan du projet, la prochaine tâche et le terminal `ADA.SYS`.

---

## 2. Comprendre le terminal visuel `ADA.SYS`

Le terminal affiche en temps réel les vraies opérations exécutées par Ada (sans bruit fictif) :

- **Mode replié (par défaut)** : les **3 dernières étapes** en cascade horodatée (`HH:MM:SS`) avec fondu d’opacité.
- **Mode déplié (clic / toucher)** : journal complet des **24 dernières actions** avec barre de défilement et bouton **Effacer**.
- **Position libre et mémorisée** : glissez l’en-tête (`ADA.SYS`) pour placer le terminal où vous voulez sur mobile, moniteur ou TV. Sa position est sauvegardée automatiquement (incluse dans la sauvegarde ZIP) ; **double-cliquez** sur l’en-tête ou utilisez **Replacer les cartes** pour revenir à sa position d’origine.
- **En-tête d’état dynamique** : `VEILLE`, `LIAISON`, `ÉCOUTE`, `ÉCOUTE · VISION`, `ANALYSE`, `PAROLE`, `MICRO COUPÉ`, ou `RECONNEXION 1/2`.

### Codes couleur des notifications

| Pastille | Signification | Exemples |
| --- | --- | --- |
| **Bleu pulsant** | Étape en cours d’exécution | Liaison vocale, analyse de besoin, appel d’outil, création d’archive ZIP |
| **Vert émeraude** | Étape réussie et confirmée | Session ouverte, projet créé (`v1`), profil enregistré, restauration vérifiée |
| **Cyan** | Information neutre | Réponse vocale en cours, mise en veille |
| **Ambre** | Attention / action requise | Précisions nécessaires, reconnexion automatique, réinitialisation |
| **Rouge** | Erreur explicite | Réseau interrompu, quota atteint, accès refusé |

---

## 3. Configuration audio pour micro externe (BM-800 / carte son V8)

Ada utilise l’architecture audio moderne **`AudioWorklet`** (avec repli automatique si le navigateur ne la prend pas en charge) et un contrôle de congestion WebSocket pour éviter les saccades.

1. Ouvrez **Paramètres → Microphone et traitement audio**.
2. Sélectionnez explicitement votre entrée audio (ex. : *USB Audio / Carte V8 / BM-800*) puis cliquez sur **Tester le micro** pour vérifier le vumètre en direct.
3. Ajustez les traitements navigateur selon votre matériel :
   - **Réduction du bruit** : utile sur un micro d’ordinateur portable ; essayez de la **désactiver** avec une carte son externe qui traite déjà le signal.
   - **Annulation d’écho** : laissez **activée** si vous utilisez des haut-parleurs (inutile au casque).
   - **Contrôle automatique du gain (AGC)** : désactivez-le si la carte V8 gère déjà votre niveau de gain matériel.
4. En cas de coupure réseau passagère, Ada tente automatiquement **jusqu’à 2 reconnexions** espacées et affiche la progression dans `ADA.SYS`.

---

## 4. Caméra d’établi et inventaire photo

- **Sélection persistante** : choisissez entre webcam intégrée, caméra externe USB ou caméra arrière du téléphone dans **Paramètres → Caméra**.
- **Vision en direct (1 FPS)** : activez la caméra via la capsule du bas ou dites *« Active la caméra »* pour montrer une pièce ou un montage à Ada.
- **Inventaire photo structuré** : utilisez le bouton **Appareil photo** (ou *« Scanne cette pièce »*) pour analyser des composants. Aucune pièce n’est ajoutée sans **validation humaine préalable**.
- **Organisation physique** : renseignez le champ **Emplacement** (ex. : *Tiroir B2*, *Boîte Capteurs*, *Étagère haute*) pour retrouver rapidement chaque composant lors d’un nouveau projet.

---

## 5. Reconnaissance personnelle et civilités

Pour qu’Ada joue pleinement son rôle d’assistante personnelle :

1. Ouvrez **Paramètres → Votre identité & civilités** (ou présentez-vous directement à l’oral : *« Appelle-moi Gabriel »*).
2. Choisissez votre **prénom**, votre **formule d’adresse** (`Monsieur`, `Madame`, `Chef`, `Prénom seul` ou formule libre) et le **registre relationnel** :
   - **Majordome distingué (vous)** : ton posé, élégant et réactif.
   - **Chaleureux & poli (vous)** : ton naturel, courtois et attentif.
   - **Complice & proactif (tu)** : ton proche, fluide et respectueux.
3. Ada adapte automatiquement ses salutations selon l’heure locale (*Bonjour*, *Bon après-midi*, *Bonsoir*) et varie ses formules de politesse et de prise de congé.

---

## 6. Mémoire fiable : ce qu’Ada retient vraiment

Ada sépare clairement deux niveaux de mémoire, consultables dans **Paramètres** :

- **Mémoire structurée validée (durable)** : décisions, préférences, contraintes, priorités et rappels enregistrés par vous ou validés à la voix (`memoriser_info`). **Tous les éléments actifs** sont transmis à Ada à chaque session.
- **Historique récent de conversation** : jusqu’à **60 échanges** conservés localement dans le navigateur ; seule la fenêtre récente bornée (28 messages / 4 800 caractères) est transmise au modèle. Les échanges plus anciens ne sont **jamais** présentés comme résumés.
- **Aperçu exact du contexte** : un volet dépliable dans les paramètres vous permet de vérifier mot pour mot ce qui est transmis à Ada.

---

## 7. Routine de sauvegarde et de restauration complète (ZIP v2)

Les données d’atelier résident **localement dans votre navigateur** (`localStorage` + `IndexedDB`). Pour éviter toute perte lors d’un changement d’appareil ou d’un nettoyage navigateur :

1. Ouvrez **Paramètres → Sauvegarde complète (ZIP)**.
2. Cliquez sur **Exporter la sauvegarde ZIP** (recommandé après chaque session importante).
3. L’archive `ada-sauvegarde-AAAA-MM-JJ.zip` contient :
   - `manifest.json` (version de format `2`, compteurs, empreintes **SHA-256**)
   - `workspace.json` (projets, versions, inventaire, liste d’achats, catégories)
   - `conversation.json` (historique local)
   - `memory.json` (mémoire structurée)
   - `preferences.json` (positions des cartes HUD, caméra, micro, réglages audio, profil et civilités)
   - `photos/` + `photos-index.json` (toutes les photos stockées dans IndexedDB)
4. Pour migrer vers un autre poste ou un profil navigateur vierge, importez simplement ce fichier `.zip`. Ada vérifie chaque empreinte avant de remplacer les photos de façon transactionnelle (avec retour arrière automatique en cas d’erreur). Les anciens exports `.json` restent acceptés.

---

## 8. Sécurité et dépannage sur Render

### Variables d’environnement utiles

| Variable | Rôle concret | Recommandation |
| --- | --- | --- |
| `GEMINI_API_KEY` | Seule vraie clé API (serveur uniquement) | **Obligatoire** |
| `ADA_ACCESS_PASSCODE` | Mot de passe personnel de votre choix (6 car. min.) pour verrouiller Ada | **Fortement recommandé sur Render** |
| `ADA_DAILY_REQUEST_LIMIT` | Nombre maximal d’appels/sessions par jour (défaut : `150`) | Ajustez selon votre usage |
| `ADA_ALLOWED_ORIGINS` | Liste optionnelle d’URL externes autorisées (ex. : domaine personnalisé) | **Laissez vide** par défaut |

### Problèmes fréquents à l’atelier

- **Le serveur met ~45 secondes à répondre** : sur le forfait gratuit Render, le service se met en veille après 15 minutes d’inactivité. Patientez quelques secondes ou cliquez sur **Réessayer**.
- **On me redemande de créer un code d’accès après un redémarrage** : définissez `ADA_ACCESS_PASSCODE` dans les variables d’environnement Render pour rendre le code permanent.
- **Aucun son capté par Ada** : vérifiez le périphérique sélectionné dans **Paramètres → Microphone**, lancez le test de niveau, et vérifiez que le micro n’est pas coupé dans la barre du bas.
- **La caméra ne s’ouvre pas** : vérifiez que l’URL est bien en `https://` (ou `localhost`) et qu’aucune autre application n’occupe la webcam USB.
- **Vérifier le dépôt GitHub** : assurez-vous dans **GitHub → Settings** que la visibilité du dépôt (*Private* / *Public*) correspond bien à votre choix.

