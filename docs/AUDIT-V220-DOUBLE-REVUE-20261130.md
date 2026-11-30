# V2.2.0 — Double revue du 30 novembre 2026

## Périmètre et état

Branche feature/v2.2.0-cockpit-local-media-sequels ; PR 9 vers release/v2.2.0. Référence initiale 1b5a4dae2a8dba057ced62a5e64ca6e40399fed8. Comparaison à la version publique 2.1.3 (147 commits avant cette revue). Les passes sont des revues séparées et des tests automatisés, pas des agents IA autonomes.

CI initiale 46403252149 : security-review et electron-lock-candidate réussis ; verify bloqué par une ancienne assertion sur les vignettes d'actualités. Le test fonctionnel du nouveau lecteur avait réussi.

## Première passe — b0a3875

| Mission | Correction / contrôle |
|---|---|
| Incohérences | Assertion historique des vignettes mise en cohérence avec le lecteur natif et test réel de propagation de la nouvelle image. |
| Corrections | Refus d'écraser les données d'associations partiellement invalides ; doublon de lien de streaming refusé lors d'une modification. |
| Optimisation | Une dissociation calcule uniquement le lien du fichier ciblé ; synchronisation des plages d'épisodes. |
| Gaps | Détection des numéros manquants entre liens jusqu'à l'épisode 999, sans prétendre à l'absence physique d'un fichier. |
| Upgrade | Ne pas restaurer un ancien ready.json lorsque les mises à jour sont désactivées ; interdire l'installation. |
| Sécurité | Contrôle du chemin et de l'identité des fichiers, IPC, URL HTTP(S), protection de l'intégrité des données. |
| Contrôle | Notes de version alignées sur les sources et le lecteur d'actualités ; tests renforcés. |

La revue de sécurité et le contrôle Electron de la CI 46404829177 ont réussi ; le contrôle général était en cours lors de la seconde passe.

## Deuxième passe — revue des corrections

- Actualités : conserver les paragraphes et les longues chaînes sans perte de mots.
- Fichiers : normaliser en mémoire les anciens numéros sous forme de chaînes, préserver les plages, verrouiller les mutations asynchrones et ne pas rescanner inutilement les associations lors des rendus ordinaires.
- Upgrade : refuser la demande d'installation avant même la sauvegarde si le système est désactivé.
- Contrôle croisé : nouveaux tests de corruption, doublons, plage, focus, paragraphe, mise à jour désactivée, coût de la dissociation et absence de lecture disque pendant le rendu.
- Contrôle global : scripts/test-v220-full-code-audit.cjs analyse la syntaxe de tous les fichiers JavaScript/CJS/MJS répertoriés dans le manifeste (y compris les tests et le site), recense les canaux IPC et vérifie la présence de contrôles d'expéditeur. Il n'exécute aucun code applicatif ni requête réseau. Le manifeste SHA-256 est vérifié séparément. 191 suites prévues.

## Conditions non levées

Une analyse syntaxique globale et une revue ciblée des changements ne constituent pas une revue sémantique exhaustive de chaque ligne, un test d'intrusion indépendant, ni une validation visuelle. Attendre la CI verte du dernier commit, les compilations natives et leurs smoke tests, puis la recette VM Windows/Linux, notamment migration réelle 2.1.3, PC/NAS déconnecté, grands catalogues, zoom, les sept langues et les articles publics réels. Une opération système de fichiers bloquée sur un NAS peut dépasser le budget coopératif du scanner : mesurer en VM. Les six alertes npm modérées historiques concernent l'outillage de build ; ne pas forcer npm audit fix --force ni modifier les versions sans test de compatibilité. Les sources privées sont locales et exclues des exports ; la restauration des sauvegardes de bibliothèque ne les recrée pas.

Aucune publication, fusion ni modification des services Supabase, Vercel, Resend, Cloudflare. Pas de changement de dépendance.
