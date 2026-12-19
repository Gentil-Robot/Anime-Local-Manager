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

## Requêtes de revue et comparaison avant/après

La recette de PR exécute les requêtes nommées de `scripts/graphify-questions.json` (12 au maximum, sans secrets ni données utilisateur) via `node scripts/graphify-questions.cjs`. Modifier cette liste sur la branche de travail pour une nouvelle investigation ; le workflow lit la liste sans passer par un shell. Les résultats bornés apparaissent dans les lignes `ALM_GRAPH_QUERY`.

La référence de la phase 1 est le commit `13264c1c70e365a0c4dd9eb35ed332fdfbdbc1fe`, candidat validé en VM. Le CI extrait un deuxième graphe avec le même Graphify 0.9.129 sur un checkout séparé, puis exécute `node scripts/graphify-impact.cjs CHECKOUT_REFERENCE CHECKOUT_CANDIDAT`. Les deux checkouts doivent être propres et avoir leurs graphes générés. Le rapport `ALM_GRAPH_IMPACT` compare les identifiants de blobs suivis, les fichiers cartographiés, les relations agrégées par paire de fichiers (sans supposer leur direction), les fichiers connexes et les tests potentiellement concernés. Les entrées affichées sont limitées à 100 par catégorie, avec compteurs et indicateurs de troncature. Pas de graphe ou de sources utilisateur publiés. Le rapport ne prouve ni code mort, ni couverture exhaustive des appels dynamiques, ni gain de performance. La référence reste fixe jusqu'à une nouvelle validation de recette documentée.

## Revue des deux cycles d'importation (17 décembre 2026)

Le rapport du candidat `ef3661581effa919132333117faf572e4b4efc32` a signalé deux cycles CommonJS dans l'outillage Windows, sans cycle démontré dans le moteur ni le site :
- `build-windows-retry.js ↔ release-windows.js` : les fonctions de lancement, de construction et de nouvelle tentative réseau sont maintenant dans `windows-build-tools.js`. L'entrée CLI historique conserve ses arguments et ses exports.
- `previous-release-upgrade.cjs ↔ smoke-windows.js` : les fonctions de nettoyage de l'environnement de test et de validation de la preuve sont maintenant dans `windows-smoke-proof.js`. Le parcours de mise à niveau reste chargé uniquement au besoin et conserve les garde-fous du runner jetable.

Ces extractions ne changent pas le code des fonctions déplacées, les paramètres de publication ou les contrôles d'intégrité. Le test `test-v221-build-import-cycles.cjs` examine les deux ordres d'importation en processus séparés, les exports historiques, les preuves invalides et le refus d'une mise à niveau hors environnement autorisé.
