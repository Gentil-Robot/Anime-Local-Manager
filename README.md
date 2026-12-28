# Anime Local Manager V2.3.4 Bêta stable

Organisez votre bibliothèque d’animés, suivez vos épisodes et retrouvez vos favoris. Les données de la bibliothèque sont conservées localement.

[Site officiel](https://animelocalmanager.com/) · [Télécharger V2.3.4 Bêta stable](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.3.4) · [Toutes les versions](https://github.com/Gentil-Robot/Anime-Local-Manager/releases)

## Nouveautés de la 2.3.4

- Pour une série dont la diffusion est terminée, ouvrez sa fiche en ligne. Si AniList confirme le total et que votre fiche ne le précise pas, ALM affiche ce nombre dans la fiche et la bibliothèque.
- Le total reste disponible hors connexion. Votre progression et les totaux saisis manuellement sont conservés. Si le nombre reste inconnu, la progression conserve le point d’interrogation.

[Lire les notes de version](docs/RELEASE-NOTES-V2.3.4.md) · [Retrouver la 2.3.3](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.3.3)

## Installation sous Windows x64

Sauvegardez votre bibliothèque, téléchargez `Anime-Local-Manager-2.3.4-Setup-x64.exe` et comparez son empreinte avec `SHA256SUMS.txt`. Vous pouvez installer la 2.3.4 sur la 2.3.3. Le format des sauvegardes reste inchangé.

## Lancer l’application depuis les sources

Ce dépôt contient le code de l’application de bureau. Pour obtenir les médias, clonez le dépôt avec Git LFS. Utilisez la version de Node.js indiquée dans `.node-version` si ce fichier est présent.

```sh
git lfs pull
npm ci
npm run app
```

[Licence du code](LICENSE) · [Signaler un problème de sécurité](SECURITY.md)

Les données, illustrations et médias restent soumis aux droits de leurs auteurs respectifs.
