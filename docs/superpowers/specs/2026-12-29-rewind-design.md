# Rewind : le bilan de l'année

Date : 2026-12-29. Statut : approuvé.

## Intention

Donner à chacun le bilan de son année, tous médias confondus, et de quoi le partager. À sortir avant fin janvier : après, il perd son intérêt.

## Approches

| Calcul | Pour | Contre |
|---|---|---|
| **Dans le navigateur (retenu)** | Aucune donnée nouvelle, aucun coût serveur | Il faut charger tout le catalogue de la bibliothèque, comme Statistiques |
| Côté serveur | Prêt à l'ouverture | Quota Firestore (plan Spark), données à stocker et à tenir à jour |
| Page publique | Lien partageable | Question de vie privée en plus ; une image suffit |

## Périmètre

- Page `/rewind`, ouverte depuis Statistiques, avec choix de l'année (celles qui ont une activité datée).
- Année proposée : l'année en cours en décembre, sinon la précédente ; à défaut, la plus récente avec de l'activité.
- Contenu : heures approximatives, épisodes, films, œuvres terminées par catégorie, activité par mois, mois record, plus longue série de jours, top 5 des œuvres les plus suivies, genres, mieux notées.
- Image 1080 × 1350, texte et couleurs Jilu, sans affiches. Partage natif si disponible, sinon téléchargement. Rien n'est envoyé à un serveur.
- Import TV Time : le film reçoit sa date de visionnage (`finishedAt`). Réimporter complète les films déjà présents qui n'ont pas de date, sans rien réécrire d'autre.

Hors périmètre : page publique, notification, comparaison entre amis, revisionnages (chantier suivant).

## Règles de calcul

- Jour et année dans le fuseau de l'appareil.
- Durées moyennes de Statistiques : série 45 min, animé 24, titre 4, film 120. Mangas, livres et jeux ne comptent pas dans les heures (rien ne permet de les dater ou de les mesurer).
- **Cochages en bloc** : plus de 24 h de contenu daté de la même minute n'a pas pu être suivi à ce moment-là (« Tout marquer », import sans dates). C'est exclu, et la page dit combien d'éléments l'ont été. Un chapitre de manga y pèse 5 min.
- Œuvre terminée dans l'année : statut « terminé » et `finishedAt` dans l'année ; sans `finishedAt` (séries importées), date du dernier épisode vu.
- Les mieux notées : œuvres suivies ou terminées dans l'année. La note elle-même n'est pas datée.

## Limites

- Un import antérieur sans date a pris la date du jour de l'import : exclu seulement si le bloc dépasse 24 h.
- Dans l'export RGPD, l'import prend la plus ancienne date connue d'un film ; elle peut être celle de l'ajout à la liste. Non vérifié sur un vrai export.
