# Anime Local Manager V2.2.1 Bêta stable

Organisez votre bibliothèque d’animés, suivez vos épisodes et retrouvez vos favoris. Les données de la bibliothèque sont conservées localement.

[Site officiel](https://animelocalmanager.com/) · [Télécharger V2.2.1 Bêta stable](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.2.1) · [Toutes les versions](https://github.com/Gentil-Robot/Anime-Local-Manager/releases)

## Nouveautés de la 2.2.1

- La recherche de nouvelles saisons conserve les résultats déjà vérifiés quand AniList impose une attente. Vous pouvez annuler l’attente et reprendre après un redémarrage.
- Les recherches dans la bibliothèque tiennent compte des modifications du catalogue même si le nombre de fiches reste identique.
- L’ajout manuel enregistre la fiche avant de confirmer l’opération et évite les doublons, y compris hors connexion.
- Les contrôles du moteur local ont été renforcés. Cette version utilise Electron 45.8.1.

## Installation sous Windows x64

Sauvegardez votre bibliothèque, téléchargez `Anime-Local-Manager-2.2.1-Setup-x64.exe` et comparez son empreinte avec `SHA256SUMS.txt`. Vous pouvez installer la 2.2.1 sur la 2.2.0. Le format des sauvegardes reste inchangé.

## Lancer l’application depuis les sources

Ce dépôt contient le code de l’application de bureau. Pour obtenir les médias, clonez le dépôt avec Git LFS. Utilisez la version de Node.js indiquée dans `.node-version` si ce fichier est présent.

```sh
git lfs pull
npm ci
npm run app
```

[Licence du code](LICENSE) · [Signaler un problème de sécurité](SECURITY.md)

Les données, illustrations et médias restent soumis aux droits de leurs auteurs respectifs.
