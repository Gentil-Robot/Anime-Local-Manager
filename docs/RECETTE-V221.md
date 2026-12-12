# ALM — V2.2.1, chantier de stabilisation (7 décembre 2026)

Base immuable : v2.2.0, commit 733db618f08ed2bcae83075598ef3073f95a78c8. Ne pas publier ni modifier le tag ou les services en production. La numérotation et le processus de distribution V2.2.1 seront préparés séparément après recette.

## Nouvelles saisons
Retour utilisateur : diagnostic répété ALM_ANILIST_RATE_LIMIT, progression bloquée et annulation non aboutie. Le scan réessayait les lots même lorsque le transport avait ouvert une temporisation globale ; cette temporisation disparaissait au redémarrage du moteur. L'ancien adaptateur Jikan utilisait en réalité MAL/Kitsu ; une fiche Kitsu sans champ relations ne doit pas être considérée comme une liste vide vérifiée.

Premier correctif :
- Persistance bornée et atomique du délai AniList dans le cache utilisateur ; aucune requête ni identifiant personnel stocké.
- Une reprise automatique après le délai fournisseur si celui-ci ne dépasse pas 120 secondes, une seule fois par analyse. Au-delà ou en cas de deuxième limitation, différer le réseau, conserver les résultats locaux et déclarer la recherche partielle.
- Annulation du lot AniList et de la temporisation via AbortController, puis sauvegarde des lots déjà vérifiés. Les autres fournisseurs déjà en cours restent bornés par leurs délais ; leur propagation d'annulation reste à traiter.
- Pas de cache global marqué complet sur une recherche partielle ; conserver la dernière vraie date de réussite et les résultats antérieurs filtrés.
- Récupération du panneau en cas de tâche disparue après redémarrage du moteur, sans réinitialiser la bibliothèque.
- Repli individuel uniquement si le fournisseur officiel MAL est configuré et a retourné des relations explicites ; ne pas réactiver Jikan public.

Validation à effectuer : tests hors ligne, recette de la bibliothèque réelle (108 propositions observées), annulation avant et pendant attente/réseau, redémarrage, résultat partiel et nouvelle recherche. Reprise automatique persistante d'une tâche après crash (au-delà de la temporisation et réutilisation des caches) et harmonisation avec les autres tâches ALM Pulse restent à implémenter.

## Actualités
Demande mémorisée du 28 novembre : résumé RSS et texte complet trop court/illisible. Le lecteur V2.2.0 a déjà été corrigé (lecteur v2, articles courts/CJK, paragraphes, cache versionné, RSS content:encoded, accès restreints respectés). Rejouer test-v220-news-reader.cjs et tester les nouvelles sources réelles signalées, sans abaisser les garde-fous ni contourner les restrictions. Aucun nouveau changement du lecteur sans cas reproduit.

## Validation
Nouvelle suite test-v221-season-cooldown.cjs ; vérification intégrale du plan existant. PR brouillon, aucun paquet public.

## Veille du 30 novembre au 7 décembre, complément du 9 décembre 2026

- CI du 7 décembre, run 47793778212 : intégrité des 909 sources OK et audit production zéro alerte ; audit complet bloqué par 13 alertes (2 élevées, 11 modérées) sur l'outillage tar, ws, glob, minimatch. Ne jamais utiliser npm audit fix --force.
- Candidat Electron 45.6.2 (8 décembre), Chromium 156.0.8078.129, Node embarqué 24.23.0. Node annonce de nouveaux correctifs élevés pour le 9 décembre : vérifier les versions réellement publiées et leur intégration à Electron avant toute distribution. Ne pas confondre Node du build et Node embarqué.
- Candidats SDK Supabase 2.120.0, sql.js 1.17.0 ; Express 4.22.3, Multer 2.5.0, esbuild 0.28.2 et electron-builder 26.16.1 conservés dans leurs branches stables tant qu'aucune version compatible plus récente n'est confirmée.
- Candidats tar 8.1.5 et ws 8.23.1 à résoudre dans le registre npm officiel. Le changement majeur tar exige une recette native ; glob/minimatch nécessitent un contrôle des anciens appels synchrones/callback et des versions ASAR/universal/rimraf, sans substitution globale aveugle.
- Recette indépendante sans publication : inventaire dist-tags, génération de lockfile par npm, vérification des empreintes, installation sans scripts, audits stricts. Les changements de lock restent des artefacts de revue tant qu'ils ne sont pas explicitement intégrés.
- Tests indépendants AniList, interruption et RSS exécutés même si l'audit outillage bloque la recette complète. Aucun relâchement des critères existants.

### Résultat de la première recette du 9 décembre

Run 48293154552 : job 148265580218 réussi (AniList, annulation et reprise du panneau, RSS). Job 148265580118 réussi : lock résolu avec Node 24.23.0 / npm 11.21.3, installation sans scripts, chargement des bibliothèques et fixture SQLite OK, audit production 0, audit complet 0 élevée/critique et 11 modérées. Lockfile intégré uniquement après reproduction de son SHA-256 exact (c1de95665923775c73200f864012ddc115c9d93c4079656ea7cf5bedf6af9d01). Electron 45.6.2, SDK 2.120.0, sql.js 1.17.0, tar 8.1.5 et ws 8.23.1 sont des candidats de développement, pas une distribution validée. Les vérifications natives restent obligatoires ; reconstruire le bundle Web Supabase séparément avant un futur déploiement. Le registre confirme electron-builder 26.18.1 (branche v26), publication amont du 26 octobre ; nouvelle résolution isolée demandée avec les correctifs NSIS et confinement des fichiers ASAR. Les alertes modérées sur les dépendances historiques ne sont pas masquées.

Deuxième résolution officielle : run 48293734754, job 148267594844 réussi. electron-builder 26.18.1 et ses dépendances compatibles intégrés, lock SHA-256 adff11e0e5c753bf8ee669585fc4827d689b59960bf02654d5459f5372a47606. Chargement des modules et fixture SQL réussis ; 0 vulnérabilité production, 0 élevée/critique, 11 modérées restant dans glob/minimatch et leurs dépendants. Les tests de compilation Windows et Linux sont encore requis. Aucun remplacement aveugle des API historiques de glob/rimraf, aucun contournement de l'audit.

### Reprise après interruption et quotas

Ajout d'un cache de relations vérifiées borné par profil, persisté après chaque lot réussi (y compris les listes vides explicitement confirmées), avec TTL, exclusion des identifiants invalides et écriture atomique. Les réponses GraphQL partielles ne peuvent plus faire passer un champ de relations absent pour un résultat vide vérifié. Réutilisation des lots après redémarrage et une tentative de reprise automatique d'une tâche réellement interrompue ; une annulation utilisateur est persistée avant réponse et n'est jamais relancée automatiquement. Le transport AniList réel partage une file de départs espacés de 2,1 secondes, sans dépasser la limite documentée de 30/min et sans contourner le délai fournisseur. La maintenance respecte le délai de reprise et ne valide pas un résultat partiel comme succès. Tests hors ligne supplémentaires. L'annulation directe des recherches de métadonnées MAL/Kitsu reste à propager dans leurs transports avant distribution.

## Recette native complementaire

La PR V2.2.1 declenche une recette native de securite et, apres verification complete, deux compilations internes Windows et Linux avec identite VM isolee. Seuls les rapports de compatibilite sont conserves ; aucun binaire public ni mise a jour de la V2.2.0. Le libelle technique 2.2.0 des fixtures est intentionnel tant que la migration de version n'est pas validee. Les controles Chromium correspondent a Electron 45.6.2. Ne pas considerer la recette reussie avant les conclusions des jobs.

### Correctifs du 9 décembre, deuxième passage

- La recette 48295425660 valide 132 suites structure/régression et la revue native ; le test de construction attendait encore undici 6.29.1 au lieu de 6.29.2. Nouveau pin SHA-512 à vérifier contre le registre officiel dans le job de résolution, contrôle exact conservé. La branche 7.x de l'outillage nécessite aussi 7.30.5 (correctifs du 4 décembre) ; candidat npm indépendant avec contraintes distinctes 6.x et 7.x.
- Node de compilation 24.24.0, minimums 22.24.0 / 24.24.0 (bulletin officiel du 9 décembre). Electron 45.6.2 embarque toujours 24.23.0 ; ne pas assimiler mise à jour du build et correction embarquée. La distribution reste bloquée en attente de preuve de correction amont. Les tests de compatibilité native vérifient les deux versions séparément.
- Reconstruction du bundle communautaire à partir du SDK 2.120.0 dans une recette jetable, revue des tests locaux, patch généré comme artefact. Aucun déploiement, aucune modification de données ou de configuration Supabase. Le changelog Supabase a été vérifié : les nouveautés alpha Storage/OAuth et les migrations d'autres SDK ne sont pas introduites dans ce correctif.

### Annulation MAL / Kitsu

Propagation du signal d'annulation aux transports MAL/Kitsu et AniList pour les recherches de nouvelles saisons ; délais par requête et délai global, annulation d'une attente dans la file et pas de repli réseau après annulation. Requêtes partagées des autres pages préservées, cache de succès inchangé, annulation non assimilée à une panne fournisseur. Tests hors ligne supplémentaires : annulation MAL en cours, absence de repli Kitsu, absence de cooldown artificiel, annulation d'une requête en file et réutilisation des slots. Les tests ciblés doivent réussir avant la recette native.

### Résolution npm vérifiée

Le job 148425899951 de la recette 48338451510 a résolu et installé le candidat avec npm ci --ignore-scripts --engine-strict. Le lockfile obtenu (SHA-256 227b073bfb6f927785ed621f7f29a676371a9087b2fd65f15f65fbebd6d96cbf) est intégré à l'identique ; undici 7.30.5 et 6.29.2 sont épinglés séparément et leurs intégrités SHA-512 correspondent aux métadonnées npm. Contrôles de chargement et SQLite réussis. Audit candidat : 0 vulnérabilité production, 0 élevée, 11 modérées d'outillage restantes. La nouvelle recette de la branche doit confirmer l'ensemble des modifications, notamment l'annulation des requêtes. La reconstruction web de la recette précédente a réussi, mais son patch n'est pas encore intégré ici.

### Alignement des vérifications historiques

Le job verify de 48338451510 a révélé une assertion historique de test-beta-stable.js encore figée sur les minimums Node précédents (85/86 contrôles réussis dans cette suite). Elle attend désormais strictement 22.24.0 / 24.24.0. La revue web fournit également un transfert borné et contrôlé des cinq fichiers publics générés, avec empreintes avant/après, pour intégrer exactement les résultats du build sans déployer le site.

### Intégration du bundle et réparation des manifestes

Recette 48339819255 : les 132 suites de structure et régression, la revue native de sécurité, le candidat npm, les tests ciblés et la reconstruction web sont réussis. L'échec publication de test-release-v200.cjs vient de l'incohérence de l'ordre du manifeste source avec refresh-release-manifests.cjs --check. Les 911 chemins correspondent exactement à l'arbre Git. Le manifeste est remis dans l'ordre DFS en-US utilisé par le générateur, confirmé sur le tag publié v2.2.0. Les fichiers publics générés par le job 148431927196 sont intégrés après vérification de leurs SHA-256 avant/après et du payload complet. Le générateur web conserve les métadonnées historiques du manifeste pour éviter une régression au prochain build. Aucune modification du site en production. Nouvelle recette intégrale requise.

### Electron 45.7.0 et verrou de distribution

La version stable Electron 45.7.0 (9 décembre, 16:46 UTC) apporte des backports ANGLE, Chromium, Dawn, ICU, Skia, V8 et WebRTC. Le DEPS du tag v45.7.0 confirme Chromium 156.0.8078.129 et Node v24.23.0. Le candidat npm sera résolu séparément avant intégration du lockfile. La branche 46 reste en bêta. Les tests de compatibilité internes restent autorisés, mais la distribution réelle refuse désormais un moteur Node inférieur aux seuils 22.24.0/24.24.0, contrôlé sur le binaire installé avant staging. Le script de publication vérifie aussi le plancher du Node de build et ses tests de régression sont alignés. Aucune modification du tag ou du service public.

La revue des 11 alertes modérées montre que @electron/asar 3.4.1 appelle glob via util.promisify (API callback historique) et minimatch 11 retire notamment makeRe et modifie les entrées de set. Pas de remplacement global des API incompatibles ni de rétrogradation d'electron-builder. Les versions 27 d'electron-builder actuellement publiées restent alpha. Ces alertes concernent uniquement l'outillage ; ne pas les déclarer corrigées.

### Electron 45.7.0 intégré et recette calendrier

Run 48359015289 : 132 suites structure et régressions, 13 publication, 8 interface/karaoké et 27 imports/bibliothèque réussies (180/195 confirmées). Le test HTTP du calendrier vérifiait l'erreur finale après seulement 100 itérations de 10 ms, sans vérifier que le rafraîchissement était terminé. La temporisation AniList de 2,1 s rend ce contrôle prématuré possible. Le test exige désormais explicitement un état terminal dans un délai borné de 30 s, le code ALM_CALENDAR_PARTIAL hors ligne et la conservation exacte des événements. Il est également rejoué dans la recette native indépendante. Aucune modification du comportement du calendrier ou de la protection fournisseur à ce stade.

Le candidat npm Electron 45.7.0 du job 148500170809 a réussi : seules les entrées racine et Electron ont changé ; le lockfile exact (a3524c9134c6f1b0ab4d32f56ad085876467669a71082701c68bd5f64e25b670) et l'intégrité SHA-512 vérifiée au registre sont intégrés. Audit candidat : 0 vulnérabilité production, 0 élevée/critique, 11 modérées d'outillage restantes. Les assertions natives Electron et les contrôles Chromium sont alignés. Node embarqué reste 24.23.0 ; le verrou de distribution demeure en vigueur. Aucune publication ou modification de production. Une nouvelle recette complète doit confirmer le correctif calendrier et le runtime 45.7.0.

## Intégration du 11 décembre

Réunion des deux PR #11 (saisons et runtime) et #12 (Graphify et sécurité npm) sur une branche distincte. Préservation des versions plus récentes de la PR #11 ; tar et ws reprennent les versions exactes validées en PR #12. Le test HTTP Beta50 attend désormais la fin de la migration de démarrage avant de créer ses fixtures, car la réparation locale vérifiée pouvait identifier une saison pendant le test du changement de statut. Les assertions sont conservées et renforcées ; la réparation de démarrage reste inchangée. Hypothèse à confirmer par la recette.

Graphify : requêtes IPC, SQLite, fournisseurs, sessions et revue des dépendances circulaires sur le graphe réel. Les résultats sont des pistes à confirmer dans le code ; aucun nettoyage automatique. L'outil reste hors du paquet.

La compilation VM est numérotée 2.2.1 uniquement dans un staging jetable, avec identité isolée, updater et tâches planifiées désactivés. La compatibilité de profil est testée depuis le vrai installateur 2.2.0 publié (empreinte SHA-256 et taille épinglées). Les métadonnées source historiques restent 2.2.0 jusqu'à la migration de distribution. La recette est hors production ; la publication reste interdite tant que Node embarqué 24.23.0 n'atteint pas le plancher 24.24.0. Les artefacts de CI ne constituent pas une release. Les 11 alertes modérées npm d'outillage restent sous surveillance.

Recette manuelle après les tests automatisés : VM jetable, sauvegarde préalable, sans données personnelles ni connexion à un compte pendant le verrou runtime ; vérifier Cockpit, bibliothèque, import/export, données locales, restauration, statuts et reprise après arrêt du moteur. Les vérifications en ligne et la vraie mise à jour 2.2.0 vers 2.2.1 restent à faire après correction du runtime.

### Revue complémentaire du graphe et des annulations

- Graphify : 600 fichiers de code détectés, 7 090 nœuds, 14 524 relations, 562 fichiers sources associés, 15 fichiers SQL, 36 fichiers sans symboles. Les 424 nœuds sans lien entrant sont des pistes, pas des preuves de code mort.
- Les deux cycles d’imports sont limités aux scripts de compilation (`build-windows-retry` / `release-windows`) et de recette (`smoke-windows` / `previous-release-upgrade`). L’un des imports de chaque cycle est différé ; pas de suppression automatique ni de modification non justifiée.
- Vérification directe des gardes IPC (origine, frame principale, webContents) et du stockage SQLite (contrôles d’intégrité, clés étrangères, trusted_schema désactivé). Cette revue ciblée ne constitue pas un audit exhaustif de toutes les fonctions.
- Une annulation durant l’attente de la base doit être enregistrée même avant le premier état running. La route refuse de confirmer la persistance si l’écriture échoue ; l’exécuteur n’écrase plus l’état annulé. Test hors ligne de la vraie route et de la branche d’arrêt précoce, y compris erreur de disque et conservation du dernier résultat.

### Phase 1 — optimisation ciblée et analyse d’impact

Référence de comparaison : candidat VM validé `13264c1c70e365a0c4dd9eb35ed332fdfbdbc1fe`. Ajout d'une liste de requêtes Graphify versionnée, d'une comparaison de graphes sur deux checkouts et de tests synthétiques du rapport. Première correction ciblée dans `lib/season-relations-checkpoint.js` : recherche dichotomique du plus grand suffixe tenant dans le budget JSON, sans changer l'ordre d'éviction ni la limite de taille. Le test compare les octets au calcul linéaire historique, y compris Unicode, redémarrage, limites exacte et vide, et borne le nombre de sérialisations du cache. Pas de modification SQL, des paramètres de sécurité, de l'interface ou de la production. Validation CI requise pour ce nouveau candidat.

### Phase 1 — cohérence du catalogue SQLite

Revue des chemins d'accès `db.js`, index de titres en worker et `lib/sqlite-disk.js`. Le cache des facettes dépend désormais d'une révision de contenu invalidée après chaque mutation metadata validée, même si le nombre de lignes est identique. Un résultat de worker construit sur une ancienne révision de contenu ne peut plus être installé. La révision d'identité utilisée pour les saisons demeure distincte, et les mises à jour non identitaires actualisent les lignes de l'index existant. Les recherches ne changent pas de classement ; les facettes restent isolées des mutations des appelants. Les imports sans index déjà construit évitent les copies de lignes inutiles. `DiskDatabase.run` libère sa déclaration temporaire même en cas d'erreur. Tests dans les deux moteurs de stockage, sans migration ni changement de schéma. Les performances sont à confirmer par la recette ; aucun gain CPU global revendiqué.

### Phase 1 — nettoyage de fonctions historiques

Suppression candidate de cinq déclarations privées non référencées dans `server.js` : helpers de copie, calcul d'identifiant, déduplication historique des notes et ancien cache BetaSeries. Les opérations actives restent inchangées. Aucun fichier de données utilisateur ou migration supprimé. La CI Graphify vérifie le dépôt suivi de la référence VM par `git grep`, exige exactement une référence (la déclaration) par symbole, contrôle l'absence de recherche dynamique directe et confirme l'absence de ces noms dans le serveur candidat. Si une autre référence existe, ne pas valider la suppression avant revue. Recette complète obligatoire ; cette vérification n'établit pas l'inutilité des autres feuilles du graphe.
