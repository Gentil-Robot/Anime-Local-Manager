# Anime Local Manager

**Votre bibliothèque d'animés, vos saisons et vos souvenirs, au même endroit.**

Anime Local Manager (ALM) est une application **locale, gratuite et open source (MIT)** pour organiser sa collection d'animés sous Windows et Linux. La bibliothèque reste locale par défaut ; la communauté est facultative.

[**Site officiel**](https://animelocalmanager.com/) · [**Téléchargements GitHub**](https://github.com/Gentil-Robot/Anime-Local-Manager/releases) · [**Discord**](https://discord.gg/9KJ8MqhKh7) · [**Notes de la V2.2.1**](docs/RELEASE-NOTES-V2.2.1.md) · [**Historique des versions**](docs/)

## V2.2.1 Bêta stable en préparation

Cette version améliore la reprise des recherches de nouvelles saisons et renforce les contrôles du moteur local. Elle embarque Electron 45.8.1, Node.js 24.24.0 et Chromium 156.0.8078.157. La compilation utilise Node.js 24.24.0 LTS.

Les sources de la branche `main` correspondent à la 2.2.1. Pour installer ALM, choisissez une version publiée sur GitHub. Les paquets VM TEST sont réservés aux essais et utilisent un profil séparé.

La V2 représente environ **six mois de travail**, avec de nombreuses bêtas de développement non publiées. La première **V2.0.0 Bêta stable** a été rendue publique le **7 novembre 2026**. Les fichiers et numéros des anciennes bêtas restent dans l'historique technique.

### Télécharger

- [Version publique V2.2.0](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.2.0)
- [Version précédente V2.1.3](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.1.3).
- [Release publiée V2.1.2](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.1.2) — historique.
- [Toutes les releases](https://github.com/Gentil-Robot/Anime-Local-Manager/releases), dont la [V2.0.0](https://github.com/Gentil-Robot/Anime-Local-Manager/releases/tag/v2.0.0).

Le fichier de mise à jour prévu pour Windows est `Anime-Local-Manager-2.2.1-Setup-x64.exe`. Le canal reste **bêta publique**. Après publication, vérifiez l’empreinte SHA-256 de l’installateur à partir de la page GitHub de la version.

## Fonctionnalités

- **Bibliothèque personnelle :** fiches, statuts, épisodes, favoris, notes, filtres, sauvegardes et restauration.
- **Imports et catalogue :** listes BetaSeries (CSV) et XML ; **30 430 fiches** de catalogue embarquées pour un fonctionnement local.
- **Découverte :** recherche, recommandations, nouvelles saisons, classement, calendrier et actualités.
- **Anime DNA et Mes souvenirs :** exploration des profils d'animés, historique personnel et carnet de souvenirs.
- **Dictionnaire :** 162 termes illustrés autour de l'animation japonaise.
- **Communauté facultative :** amis, bibliothèques partagées, animés en commun, recommandations et contrôles d'âge et de confidentialité.
- **Sept langues :** français, anglais, espagnol, allemand, japonais, portugais brésilien et chinois simplifié.

## Windows

**Distribution publique ciblée :** installateur NSIS x64 uniquement. La version portable Windows n'est plus proposée.

Pour compiler les sources sous Windows, installer Node.js `24.24.0` LTS (version épinglée en CI), npm 10+, Git et Git LFS, puis :

```powershell
npm ci
npm run verify
```

Pour lancer l’application depuis les sources, utilisez `npm run app`. La création de l’installateur NSIS de diffusion est réservée à la branche de livraison et au processus de validation Windows. Les contrôles incluent l’installation, la reprise des données et la mise à jour depuis la version précédente.

## Linux

Les sources fonctionnent aussi sur Linux. Les paquets **AppImage** et **DEB** sont prévus, mais leur publication binaire doit faire l'objet d'une validation distincte de la recette Windows.

Après installation de Node.js 24.24.0 LTS (ou 22.24.0+ dans la branche 22), npm et Git LFS :

```bash
git lfs pull
npm ci
npm run app
```

La construction Linux peut se lancer avec `bash "Creer App Linux.sh"`. Elle produit les livrables dans `dist/` si l'environnement est compatible.

## Développement et contributions

```bash
npm ci
npm run app             # application Electron
npm run verify          # vérification du projet
npm run build:community # génération locale des fichiers du site communautaire
```

Consultez [CONTRIBUTING.md](CONTRIBUTING.md) pour contribuer, [SECURITY.md](SECURITY.md) pour signaler un problème de sécurité et [LICENSE](LICENSE) pour la licence MIT du code. **Les contenus tiers, métadonnées et jaquettes conservent leurs conditions de licence propres.** La publication du code ou la compilation ne déploie pas Vercel, Supabase, Cloudflare ou Resend.

### Sauvegardes et Confidentialité

Les données principales restent sur l'ordinateur de l'utilisateur. Faites une sauvegarde avant toute migration importante. Les fonctionnalités de communauté demandent une activation volontaire et appliquent les restrictions de partage et d'âge.

### Historique des versions

Les [notes de version](docs/) décrivent les changements apportés à chaque version depuis la [V2.0.0](docs/RELEASE-NOTES-V2.0.0-BETA.md).

---

**Gentil Robot** · [animelocalmanager.com](https://animelocalmanager.com/) · *物語が息づく場所* — Là où les histoires prennent vie.
