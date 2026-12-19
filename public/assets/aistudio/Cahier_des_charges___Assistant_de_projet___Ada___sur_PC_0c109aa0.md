# Cahier des charges — Assistant de projet « Ada » sur PC

Gildas NZIKOUNÉ · Version 1.0 · 19 décembre 2026

## 1. Contexte et origine

Ce projet reprend le concept d’un assistant personnel de type « Jarvis », présenté dans une vidéo YouTube : un assistant nommé Ada, construit sur un Raspberry Pi 5, qui voit, entend et parle grâce à un modèle multimodal cloud (Gemini). Dans la vidéo, Ada aide à planifier des projets d’ingénierie, tient l’inventaire des pièces de l’utilisateur grâce à une caméra, génère des pièces 3D en code (bibliothèque Build123d) et pilote une imprimante 3D.

Deux contraintes distinguent ma version de celle de la vidéo :

- Je n’ai pas de Raspberry Pi : le projet tourne sur mon PC.
- Je n’ai pas d’imprimante 3D : la partie impression est retirée et la partie CAD est reportée.

## 2. Objectifs

1. Disposer d’un assistant capable de transformer une idée de projet en plan structuré en phases, avec une liste de pièces.
2. Tenir automatiquement l’inventaire de mon matériel à partir de photos, afin d’éviter de racheter ce que je possède déjà.
3. Comparer la liste de pièces d’un projet avec l’inventaire et indiquer ce qui manque.
4. Utiliser uniquement des outils gratuits, sans dépense obligatoire.

## 3. Périmètre

| Inclus (version 1) | Reporté | Exclu |
| --- | --- | --- |
| Assistant de projet (plan, phases, liste de pièces) | Génération de CAD avec Build123d et export STL/STEP | Pilotage d’une imprimante 3D |
| Inventaire par photo avec validation manuelle | Interface vocale (voix en temps réel) | Matériel dédié type Raspberry Pi |
| Comparaison pièces nécessaires et stock | Image d’inspiration générée par IA | Fonctionnement entièrement hors ligne |
| Interface en ligne de commande | Interface web locale |  |

## 4. Contraintes et hypothèses

- **Matériel :** un PC avec webcam. Un micro et des haut-parleurs ne servent qu’à la version vocale, reportée.
- **Budget :** zéro. L’API Gemini est utilisée via la clé gratuite de Google AI Studio. Les quotas et les conditions d’utilisation du palier gratuit sont à vérifier avant le développement, notamment l’usage des données envoyées.
- **Connexion :** le projet dépend d’Internet. La connexion pouvant être instable, le programme doit gérer proprement les échecs réseau (nouvelle tentative, message clair, aucune perte de données).
- **Langue :** interface et réponses en français.
- **Séparation des données :** le projet vit dans un dossier et un environnement Python dédiés, avec une clé API propre au projet. Aucune donnée personnelle ou professionnelle n’y est placée.

## 5. Exigences fonctionnelles

### Module A — Assistant de projet

- **A1.** L’utilisateur décrit une idée en langage naturel ; l’assistant crée un dossier de projet.
- **A2.** L’assistant pose des questions de clarification quand la description est ambiguë, au lieu de deviner.
- **A3.** Il produit un plan découpé en phases, modifiable ensuite par l’utilisateur (fichier Markdown ou JSON lisible).
- **A4.** Il produit une liste de pièces avec nom, quantité et rôle de chaque pièce.
- **A5.** Chaque modification demandée met à jour le plan et conserve un historique des versions.

**Critère d’acceptation :** à partir de la phrase « je veux un petit moteur avec une hélice et un bouton », le programme produit un dossier contenant un plan en phases et une liste de pièces cohérente, en moins de deux minutes.

### Module B — Inventaire par photo

- **B1.** L’utilisateur prend ou fournit une photo de ses pièces posées sur une surface.
- **B2.** Gemini renvoie une liste structurée (JSON) : nom de la pièce, catégorie, quantité estimée, niveau de confiance.
- **B3.** Avant tout enregistrement, l’utilisateur valide, corrige ou rejette chaque ligne.
- **B4.** Les pièces validées sont stockées dans une base SQLite avec la date d’ajout et le chemin de la photo.
- **B5.** L’utilisateur peut chercher, modifier la quantité ou supprimer une pièce.

**Critère d’acceptation :** sur une photo de 10 pièces distinctes, au moins 7 sont correctement identifiées, et toute erreur peut être corrigée avant enregistrement.

### Module C — Comparaison projet et stock

- **C1.** Pour un projet donné, le programme compare la liste de pièces à l’inventaire.
- **C2.** Il affiche trois groupes : pièces disponibles, pièces insuffisantes, pièces manquantes.
- **C3.** Il propose une liste d’achats à partir des pièces manquantes.

**Critère d’acceptation :** si l’inventaire contient 2 résistances et que le projet en demande 4, le programme indique « insuffisant : 2 manquantes ».

### Modules reportés

- **D — CAD :** génération de code Build123d, exécution automatique, renvoi des erreurs à Gemini jusqu’à obtention d’un modèle valide, export STL/STEP. Reporté car l’absence d’imprimante empêche toute validation physique des pièces générées.
- **E — Voix :** conversation orale avec l’assistant. Reportée car c’est la partie la plus fragile (latence, coupures, gestion du micro) et la moins utile à la valeur principale.

## 6. Exigences non fonctionnelles

- **Fiabilité :** aucune pièce n’est enregistrée sans validation humaine. Chaque écriture en base est annulable.
- **Robustesse réseau :** en cas d’échec d’appel à l’API, le programme réessaie puis conserve la demande sans la perdre.
- **Sécurité :** la clé API est stockée dans un fichier de configuration non versionné (jamais dans le code). Les photos et la base restent en local.
- **Coût :** respect des quotas du palier gratuit ; le programme affiche un message clair quand le quota est atteint.
- **Maintenabilité :** code découpé par module (projets, inventaire, comparaison), avec un fichier README expliquant l’installation.
- **Utilisabilité :** utilisable sans connaître le code ; commandes simples et messages en français.

## 7. Architecture technique proposée

| Couche | Choix | Justification |
| --- | --- | --- |
| Langage | Python 3.11 ou plus | Bibliothèques disponibles pour tous les modules |
| Modèle IA | API Gemini (palier gratuit AI Studio) | Multimodal, gratuit pour démarrer, vision incluse |
| Caméra | OpenCV, ou import d’une photo existante | Fonctionne avec une webcam standard |
| Stockage | SQLite pour l’inventaire, fichiers Markdown/JSON pour les projets | Aucun serveur à installer, lisible et modifiable à la main |
| Interface | Ligne de commande (version 1) | Plus rapide à construire et à déboguer |

**Structure de dossiers :**

- `ada/` : code du programme
- `projets/` : un sous-dossier par projet (plan, liste de pièces, historique)
- `inventaire/` : base SQLite et photos
- `.env` : clé API (non versionné)

**Tables principales (SQLite) :**

- `pieces` : id, nom, catégorie, quantité, emplacement, photo, confiance, validée, date d’ajout
- `projets` : id, nom, description, statut, date de création
- `pieces_projet` : projet, nom de la pièce, quantité requise, lien vers la pièce en stock, statut

## 8. Choix techniques remis en question

- **Gemini cloud plutôt que modèle local.** Avantage : qualité et vision sans matériel puissant. Inconvénient : dépendance à Internet et envoi des photos et textes à un service tiers. Pour un projet d’apprentissage et de prototype, le cloud se justifie ; il faudra le réévaluer si des données sensibles entrent dans le projet.
- **Photo ponctuelle plutôt que caméra en continu.** La vidéo suggère une caméra qui observe l’établi en permanence. C’est plus spectaculaire mais plus coûteux en quotas et moins fiable. Une photo déclenchée à la demande, suivie d’une validation, donne un inventaire plus propre.
- **SQLite plutôt que fichiers JSON pour l’inventaire.** Les recherches et comparaisons sont plus simples avec une base. Les projets restent en fichiers, car l’utilisateur doit pouvoir les éditer à la main.
- **CAD reporté plutôt que supprimé.** Sans imprimante, la valeur est faible. Le module reste dans la feuille de route au cas où une imprimante deviendrait accessible.
- **Ligne de commande d’abord.** Moins attractive qu’une interface graphique, mais utilisable sous pression et plus rapide à fiabiliser.

## 9. Risques

| Risque | Gravité | Réponse prévue |
| --- | --- | --- |
| La vision confond de petites pièces similaires | Élevée | Validation manuelle obligatoire, niveau de confiance affiché |
| Quota gratuit atteint ou conditions d’utilisation modifiées | Moyenne | Message clair, vérification préalable des conditions |
| Connexion Internet instable | Moyenne | Nouvelles tentatives, demandes conservées |
| Fuite de la clé API | Moyenne | Fichier `.env` exclu du dépôt, clé dédiée au projet |
| Projet trop ambitieux et jamais terminé | Moyenne | Version 1 limitée à trois modules, voix et CAD reportés |

## 10. Plan de réalisation

| Étape | Contenu | Livrable |
| --- | --- | --- |
| 1 | Script de dialogue avec Gemini, création de dossier de projet, plan en phases et liste de pièces | Module A fonctionnel |
| 2 | Photo, extraction JSON, validation manuelle, base SQLite | Module B fonctionnel |
| 3 | Comparaison projet et stock, liste d’achats | Module C fonctionnel |
| 4 (optionnelle) | CAD avec Build123d, export STL/STEP | Module D |
| 5 (optionnelle) | Interface vocale | Module E |

Chaque étape est terminée quand son critère d’acceptation est vérifié.

## 11. Journal chronologique du processus

| Ordre | Demande, décision ou point soulevé |
| --- | --- |
| 1 | **Demande :** prendre connaissance de la transcription de la vidéo sur Ada. Résumé fait ; réserves relevées : peu de détails d’implémentation, un seul essai sur la catapulte, isolation de sécurité limitée car tout passe par le cloud. |
| 2 | **Demande :** reproduire la même chose sur PC, faute de Raspberry Pi. **Décision :** le projet tourne sur PC, dans un dossier et un environnement isolés. |
| 3 | **Point de vigilance :** la voix en temps réel est la partie la plus fragile ; le CAD généré par IA exige une boucle de correction ; l’inventaire par vision demande une validation humaine ; l’isolation sur PC n’est jamais parfaite. |
| 4 | **Précision :** pas d’imprimante 3D. **Décision :** retrait de l’étape d’impression, report du module CAD, recentrage sur l’assistant de projet, l’inventaire et leur comparaison. |
| 5 | **Demande :** rédiger un cahier des charges (présent document). |

## 12. Questions ouvertes

- Quel type de matériel sera inventorié en priorité (électronique, outils, pièces informatiques) ? Cela conditionne les catégories de la base.
- L’inventaire doit-il aussi gérer l’emplacement physique des pièces (boîte, tiroir) ?
- Une interface web locale est-elle souhaitée après la version 1 ?
- Les projets doivent-ils pouvoir être partagés avec d’autres personnes, ou restent-ils strictement personnels ?
