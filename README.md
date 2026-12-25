# Anime Local Manager V2.3.1 Bêta stable

Organisez votre bibliothèque d’animés, suivez vos épisodes et retrouvez vos favoris. Les données de la bibliothèque sont conservées localement.

[Site officiel](https://animelocalmanager.com/) · [Télécharger V2.3.1 Bêta stable](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.3.1) · [Toutes les versions](https://github.com/Gentil-Robot/Anime-Local-Manager/releases)

## Correctifs de la 2.3.1

- Un clic sur une notification d’épisode ouvre la fiche habituelle de la bonne saison.
- Les informations du calendrier et du classement restent lisibles dans les fenêtres étroites.
- La fenêtre de progression reste visible pendant les mises à jour Windows lancées depuis la 2.3.1.

[Lire les notes de version](docs/RELEASE-NOTES-V2.3.1.md) · [Retrouver la 2.3.0](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.3.0)

## Installation sous Windows x64

Sauvegardez votre bibliothèque, téléchargez `Anime-Local-Manager-2.3.1-Setup-x64.exe` et comparez son empreinte avec `SHA256SUMS.txt`. Vous pouvez installer la 2.3.1 sur la 2.3.0. Le format des sauvegardes reste inchangé.

## Lancer l’application depuis les sources

Ce dépôt contient le code de l’application de bureau. Pour obtenir les médias, clonez le dépôt avec Git LFS. Utilisez la version de Node.js indiquée dans `.node-version` si ce fichier est présent.

```sh
git lfs pull
npm ci
npm run app
```

[Licence du code](LICENSE) · [Signaler un problème de sécurité](SECURITY.md)

Les données, illustrations et médias restent soumis aux droits de leurs auteurs respectifs.
