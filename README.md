# Anime Local Manager V2.3.7 Bêta stable

Organisez votre bibliothèque d’animés, suivez vos épisodes et retrouvez vos favoris. Les données de la bibliothèque sont conservées localement.

[Site officiel](https://animelocalmanager.com/) · [Télécharger V2.3.7 Bêta stable](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.3.7) · [Toutes les versions](https://github.com/Gentil-Robot/Anime-Local-Manager/releases)

## Nouveautés de la 2.3.7

- Dans le logiciel, ouvrez « Lire la charte » pour consulter les conditions sans quitter l’inscription. Le lien en double a été retiré.
- Sur le site et dans le logiciel, utilisez l’œil à droite du champ pour vérifier votre mot de passe. Le champ de confirmation garde son propre réglage. Les mots de passe sont masqués à chaque ouverture du formulaire.

[Lire les notes de version](docs/RELEASE-NOTES-V2.3.7.md) · [Retrouver la 2.3.6](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.3.6)

## Installation sous Windows x64

Sauvegardez votre bibliothèque, téléchargez `Anime-Local-Manager-2.3.7-Setup-x64.exe` et comparez son empreinte avec `SHA256SUMS.txt`. Vous pouvez installer la 2.3.7 sur la 2.3.6. Le format des sauvegardes reste inchangé.

## Lancer l’application depuis les sources

Ce dépôt contient le code de l’application de bureau. Pour obtenir les médias, clonez le dépôt avec Git LFS. Utilisez la version de Node.js indiquée dans `.node-version` si ce fichier est présent.

```sh
git lfs pull
npm ci
npm run app
```

[Licence du code](LICENSE) · [Signaler un problème de sécurité](SECURITY.md)

Les données, illustrations et médias restent soumis aux droits de leurs auteurs respectifs.
