# Anime Local Manager V2.3.6 Bêta stable

Organisez votre bibliothèque d’animés, suivez vos épisodes et retrouvez vos favoris. Les données de la bibliothèque sont conservées localement.

[Site officiel](https://animelocalmanager.com/) · [Télécharger V2.3.6 Bêta stable](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.3.6) · [Toutes les versions](https://github.com/Gentil-Robot/Anime-Local-Manager/releases)

## Nouveautés de la 2.3.6

- L’inscription se déroule en trois étapes. Créez votre compte, confirmez votre e-mail, puis choisissez votre pseudo sur le site ou dans le logiciel. Votre bibliothèque reste privée jusqu’à ce que vous décidiez de la partager.
- ALM retrouve votre session après un redémarrage si le stockage sécurisé du système est disponible.
- Dans le Cockpit, modifier le nombre d’épisodes ne déplace plus les fiches. Le passage à « Terminé » propose de noter l’animé.
- Les boutons Options sont alignés et les jaquettes restent en cache jusqu’au nettoyage manuel.
- Les recommandations entre amis gagnent des réactions, des filtres, des statistiques et une confirmation facultative de l’ajout en bibliothèque.

[Lire les notes de version](docs/RELEASE-NOTES-V2.3.6.md) · [Retrouver la 2.3.4](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.3.4)

## Installation sous Windows x64

Sauvegardez votre bibliothèque, téléchargez `Anime-Local-Manager-2.3.6-Setup-x64.exe` et comparez son empreinte avec `SHA256SUMS.txt`. Vous pouvez installer la 2.3.6 sur la 2.3.4. Le format des sauvegardes reste inchangé.

## Lancer l’application depuis les sources

Ce dépôt contient le code de l’application de bureau. Pour obtenir les médias, clonez le dépôt avec Git LFS. Utilisez la version de Node.js indiquée dans `.node-version` si ce fichier est présent.

```sh
git lfs pull
npm ci
npm run app
```

[Licence du code](LICENSE) · [Signaler un problème de sécurité](SECURITY.md)

Les données, illustrations et médias restent soumis aux droits de leurs auteurs respectifs.
