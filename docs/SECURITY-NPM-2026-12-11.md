# ALM — correction de l'outillage npm, 11 décembre 2026

Candidat de développement pour release/v2.2.1. Aucun changement de dépendance de production, de version Electron ou de numérotation ALM.

## Preuves et décisions

La recette GitHub Actions 48777429457 a résolu electron-builder 26.18.1 et les overrides tar 8.1.7 / ws 8.23.2 à partir du registre npm officiel. Le lockfile est repris du diff exact du runner ; les empreintes des archives et les entrées de production sont conservées ou contrôlées. La copie de développement undici (node-gyp) passe à 6.29.2 et le test de sécurité conserve une vérification d'intégrité stricte, actualisée aux nouvelles valeurs. Cross-spawn reste à 7.1.2.

- Audit production : 0 vulnérabilité.
- Audit complet du candidat : 0 critique, 0 élevée, 11 modérées.
- 131 suites structure et régressions passées ; la recette s'est arrêtée sur l'ancien pin undici. Nouvelle recette obligatoire avec le lockfile réellement commité.
- Graphify : recette Linux 48777429402 passée (595 fichiers, 7010 nœuds, 14355 relations, 390 communautés, 36 fichiers sans symboles, zéro token LLM et aucune vulnérabilité Python signalée). Le graphe reste hors du dépôt.

## Risque résiduel et validation

Les 11 entrées npm modérées concernent les dépendances d'outillage, principalement glob (GHSA-c6wh-w8c3-cv3g) et minimatch (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4) et leurs parents. Le registre propose une rétrogradation majeure d'electron-builder à 25.1.0 ; ne pas appliquer automatiquement npm audit fix --force. Un override incompatible de glob/minimatch pourrait modifier les API attendues par les dépendances historiques et casser la sélection des fichiers de l'installateur. Garder la surveillance des versions stables amont et les seuils existants. Ne jamais présenter cet audit comme zéro vulnérabilité globale.

Les nouvelles recettes vérifient les empreintes npm, les sources et toutes les suites habituelles, puis les builds et les tests natifs sur Windows/Linux jetables. Aucun déploiement ni publication. Le saut de version majeure de tar exige cette validation. Ne pas fusionner avant recette complète ; coordonner la fusion avec la PR #11 (saisons), notamment le manifeste de sources.
