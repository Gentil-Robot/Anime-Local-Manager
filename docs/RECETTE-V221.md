# ALM — V2.2.1, chantier de stabilisation (7 décembre 2026)

Base immuable : v2.2.0, commit 733db618f08ed2bcae83075598ef3073f95a78c8. Ne pas publier ni modifier le tag ou les services en production. La numérotation et le processus de distribution V2.2.1 seront préparés séparément après recette.

## Nouvelles saisons
Retour utilisateur : diagnostic répété ALM_ANILIST_RATE_LIMIT, progression bloquée et annulation non aboutie. Le scan réessayait les lots même lorsque le transport avait ouvert une temporisation globale ; cette temporisation disparaissait au redémarrage du moteur. L'ancien adaptateur Jikan utilisait en réalité MAL/Kitsu ; une fiche Kitsu sans champ relations ne doit pas être considérée comme une liste vide vérifiée.

Premier correctif :
- Persistance bornée et atomique du délai AniList dans le cache utilisateur ; aucune requête ni identifiant personnel stocké.
- Une reprise automatique après le délai fournisseur si celui-ci ne dépasse pas 120 secondes, une seule fois par analyse. Au-delà ou en cas de deuxième limitation, différer le réseau, conserver les résultats locaux et déclarer la recherche partielle.
- Annulation du lot AniList et de la temporisation via AbortController, puis sauvegarde des lots déjà vérifiés. Les autres fournisseurs déjà en cours restent bornés par leurs délais ; leur propagation d'annulation reste à traiter.
- Pas de cache global marqué complet sur une recherche partielle ; conserver la dernière vraie date de réussite et les résultats antérieurs filtrés.
- Récupération du panneau en cas de tâche disparue après redémarrage du moteur, sans réinitialiser la bibliothèque.
- Repli individuel uniquement si le fournisseur officiel MAL est configuré et a retourné des relations explicites ; ne pas réactiver Jikan public.

Validation à effectuer : tests hors ligne, recette de la bibliothèque réelle (108 propositions observées), annulation avant et pendant attente/réseau, redémarrage, résultat partiel et nouvelle recherche. Reprise automatique persistante d'une tâche après crash (au-delà de la temporisation et réutilisation des caches) et harmonisation avec les autres tâches ALM Pulse restent à implémenter.

## Actualités
Demande mémorisée du 28 novembre : résumé RSS et texte complet trop court/illisible. Le lecteur V2.2.0 a déjà été corrigé (lecteur v2, articles courts/CJK, paragraphes, cache versionné, RSS content:encoded, accès restreints respectés). Rejouer test-v220-news-reader.cjs et tester les nouvelles sources réelles signalées, sans abaisser les garde-fous ni contourner les restrictions. Aucun nouveau changement du lecteur sans cas reproduit.

## Validation
Nouvelle suite test-v221-season-cooldown.cjs ; vérification intégrale du plan existant. PR brouillon, aucun paquet public.
