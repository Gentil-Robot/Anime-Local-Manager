# Anime Local Manager V2.2.1 Bêta stable

## Nouvelles saisons

Quand AniList demande de patienter, ALM garde les résultats déjà vérifiés et indique si la recherche reste partielle. L’attente peut être annulée. Après un redémarrage, ALM réutilise les lots vérifiés et tient compte du délai imposé par le fournisseur.

## Bibliothèque et moteur

- Les changements de métadonnées invalident les anciens résultats de recherche, même quand le nombre de fiches ne change pas.
- Les contrôles de régression vérifient que l’ajout manuel enregistre la fiche avant de confirmer l’opération, y compris hors connexion, et qu’une seconde saisie ne crée pas de doublon.
- ALM utilise Electron 45.8.1 avec Node.js 24.24.0 et Chromium 156.0.8078.157. Les contrôles des requêtes adressées au moteur local ont été renforcés.

## Mise à jour

Sauvegardez votre bibliothèque avant l’installation. Le format de sauvegarde reste inchangé. Le paquet VM TEST utilise un profil séparé et ne remplace pas l’application installée. Pour une mise à jour normale, attendez la publication de l’installateur Windows sur le canal bêta.
