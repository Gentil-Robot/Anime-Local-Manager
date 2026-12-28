# Anime Local Manager V2.3.3 Bêta stable

Organisez votre bibliothèque d’animés, suivez vos épisodes et retrouvez vos favoris. Les données de la bibliothèque sont conservées localement.

[Site officiel](https://animelocalmanager.com/) · [Télécharger V2.3.3 Bêta stable](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.3.3) · [Toutes les versions](https://github.com/Gentil-Robot/Anime-Local-Manager/releases)

## Nouveautés de la 2.3.3

- Quand le nombre total d’épisodes est inconnu, la progression affiche par exemple **5/?**. Vous pouvez continuer à ajouter des épisodes.
- Quand vous terminez un animé sans note, vous pouvez le noter ou choisir de le faire plus tard. Cette invitation se désactive dans **Réglages → Bibliothèque**.
- La case de notation est alignée avec son libellé. L’état des métadonnées et le bouton Modifier suivent la langue choisie dans les sept langues.

[Lire les notes de version](docs/RELEASE-NOTES-V2.3.3.md) · [Retrouver la 2.3.2](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.3.2)

## Installation sous Windows x64

Sauvegardez votre bibliothèque, téléchargez `Anime-Local-Manager-2.3.3-Setup-x64.exe` et comparez son empreinte avec `SHA256SUMS.txt`. Vous pouvez installer la 2.3.3 sur la 2.3.2. Le format des sauvegardes reste inchangé.

## Lancer l’application depuis les sources

Ce dépôt contient le code de l’application de bureau. Pour obtenir les médias, clonez le dépôt avec Git LFS. Utilisez la version de Node.js indiquée dans `.node-version` si ce fichier est présent.

```sh
git lfs pull
npm ci
npm run app
```

[Licence du code](LICENSE) · [Signaler un problème de sécurité](SECURITY.md)

Les données, illustrations et médias restent soumis aux droits de leurs auteurs respectifs.
