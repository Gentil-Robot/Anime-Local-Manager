# Anime Local Manager V2.3.2 Bêta stable

Organisez votre bibliothèque d’animés, suivez vos épisodes et retrouvez vos favoris. Les données de la bibliothèque sont conservées localement.

[Site officiel](https://animelocalmanager.com/) · [Télécharger V2.3.2 Bêta stable](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.3.2) · [Toutes les versions](https://github.com/Gentil-Robot/Anime-Local-Manager/releases)

## Nouveautés de la 2.3.2

- Sur Windows x64, choisissez **Installer la MAJ** dans la notification pour télécharger la prochaine version depuis GitHub et suivre son installation dans la fenêtre ALM Updater. ALM sauvegarde la bibliothèque avant de se fermer, puis redémarre.
- Pour installer en quittant, activez la maintenance automatique et l’installation à la fermeture dans les réglages. ALM respecte le canal choisi et reste fermé une fois la mise à jour terminée.
- Les fichiers temporaires reconnus après une interruption sont nettoyés au démarrage. Les sauvegardes et le dossier Téléchargements restent intacts.
- La synchronisation communautaire vérifie la session avant de lancer les appels qui nécessitent une connexion.

La première installation depuis une version plus ancienne utilise son ancien programme de mise à jour. La nouvelle fenêtre sera disponible pour les mises à jour suivantes.

[Lire les notes de version](docs/RELEASE-NOTES-V2.3.2.md) · [Retrouver la 2.3.1](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.3.1)

## Installation sous Windows x64

Sauvegardez votre bibliothèque, téléchargez `Anime-Local-Manager-2.3.2-Setup-x64.exe` et comparez son empreinte avec `SHA256SUMS.txt`. Vous pouvez installer la 2.3.2 sur la 2.3.1. Le format des sauvegardes reste inchangé.

## Lancer l’application depuis les sources

Ce dépôt contient le code de l’application de bureau. Pour obtenir les médias, clonez le dépôt avec Git LFS. Utilisez la version de Node.js indiquée dans `.node-version` si ce fichier est présent.

```sh
git lfs pull
npm ci
npm run app
```

[Licence du code](LICENSE) · [Signaler un problème de sécurité](SECURITY.md)

Les données, illustrations et médias restent soumis aux droits de leurs auteurs respectifs.
