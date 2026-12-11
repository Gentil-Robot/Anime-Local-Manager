# Graphify local pour ALM 2.2.1 (pilote)

Outil facultatif pour les développeurs, distinct d'Electron, Node et des dépendances npm d'ALM. Ne pas installer sur les postes utilisateurs. Le paquet officiel est **graphifyy** (deux y), version pilote 0.9.129, publiée le 9 décembre 2026.

- Source : https://github.com/Graphify-Labs/graphify
- Paquet : https://pypi.org/project/graphifyy/0.9.129/
- Documentation : https://docs.graphify.com/open-source/configuration/cli

## Installation isolée

Sur le poste de développement Windows/Linux/macOS, avec Python 3.11.5 à 3.14 et uv :

```sh
uv tool install --constraint scripts/graphify-constraints.txt "graphifyy[sql]==0.9.129"
uv tool update-shell
```

Ouvrir un nouveau terminal si nécessaire. L'extra SQL permet d'examiner les migrations présentes dans le dépôt, sans connexion à une base de données. Exécuter l'installation depuis le clone ALM. Les versions Python transitives observées sur Linux sont désormais épinglées dans scripts/graphify-constraints.txt ; les empreintes des roues transitives et la compatibilité Windows/macOS restent à valider. Le CI audite l'environnement résolu via pip-audit dans un venv distinct avant l'extraction.

Depuis le clone ALM (après vérification des sources) :

```sh
node scripts/graphify-local.cjs build
node scripts/graphify-local.cjs query "ipcMain ipcRenderer contextBridge"
node scripts/graphify-local.cjs query "AniList Jikan seasons"
node scripts/graphify-local.cjs cycles
```

Utiliser le nom exact d'un symbole trouvé dans les sources pour les commandes explain, affected et path. Le rapport et le JSON sont sous .release-work/graphify/graphify-out/. Le HTML est facultatif selon la taille du graphe. Ce dossier est déjà ignoré par Git, exclu de la régénération du manifeste et hors des chemins du paquet Electron. Il peut être supprimé par un nettoyage de build : reconstruire dans ce cas.

## Politique de confidentialité

Le wrapper force le mode code uniquement (`--code-only`, `GRAPHIFY_BACKEND=none` via l'environnement), génère le rapport avec `cluster-only --no-label`, désactive les backends LLM et la journalisation des requêtes, ne transmet pas les variables de secrets usuelles au processus et n'autorise pas de commandes cloud ou de connexion à une base. .graphifyignore limite le périmètre et exclut le catalogue, les médias, les configurations sensibles, les rapports et les fixtures. Les règles ne sont pas un scanner exhaustif de secrets : travailler sur un clone de développement sans données personnelles et ne jamais indexer un dossier utilisateur. La première installation du paquet nécessite un accès au registre Python ; les analyses sont locales. Aucun hook Git ou agent global n'est installé.

## Boucle de travail des agents

1. Avant chaque revue, construire/actualiser le graphe (l'extraction réutilise ses caches).
2. Utiliser query/affected/path/explain/cycles pour localiser les dépendances.
3. Vérifier les fichiers et lignes directement ; la cartographie est une aide, pas une preuve.
4. Corriger uniquement avec tests ciblés, puis exécuter la vérification ALM habituelle.
5. Actualiser le graphe après les modifications et transmettre les références exactes à l'agent de contrôle.

En particulier, les événements Electron et DOM, SQL embarqué dans des chaînes, appels dynamiques, traductions JSON et ressources exclues nécessitent une analyse complémentaire. Les conclusions de sécurité, de code mort et de performances exigent des preuves indépendantes.

## Recette du pilote

Le workflow de PR vérifie l'empreinte publiée du wheel principal, audite les versions Python installées, contrôle les compteurs LLM à zéro immédiatement après l'extraction (avant cluster-only) et construit un graphe sur un checkout jetable du code public, et vérifie que les sources suivies restent inchangées. Aucun graphe ni journal de requête n'est publié comme artefact. Un résultat positif ne constitue pas un audit complet des dépendances ou de l'extracteur. Ne pas fusionner le pilote avant la validation de cette recette et des contrôles ALM existants.
