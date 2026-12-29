# Revisionnages et relectures

Date : 2026-12-29. Statut : approuvé.

## Intention

Garder la trace de ce qu'on revoit, relit ou rejoue, sans perdre la première date. Aujourd'hui un épisode n'a qu'une date : le revoir oblige à écraser l'historique.

## Approches

| Données | Pour | Contre |
|---|---|---|
| **Champ à part `rewatch` (retenu)** | Aucune migration ; progression, calendrier et statuts ne changent pas | Statistiques et Rewind lisent deux endroits |
| Liste de dates dans `eps` | Un seul endroit | Migration, et tous les écrans qui lisent `eps` cassent |
| « Visionnages » complets (début, fin, progression) | Permet de recommencer une série avec sa barre | Bien plus lourd ; le badge ×2 montre déjà où l'on en est |

## Données

Fiche de bibliothèque : `rewatch: { '1-3': [ts, …], w: [ts, …] }`. Même clé que `eps` pour un épisode, `w` pour une œuvre sans épisodes. La première date reste dans `eps` ou `finishedAt`. Aucune règle Firestore à changer : la fiche appartient à son propriétaire, et elle est visible si le profil est public, comme la progression.

## Comportement

- Bouton « Revu aujourd'hui » (« Relu », « Rejoué », « Réécouté » selon le média) :
  - dans la fenêtre d'un épisode déjà vu ;
  - dans une saison ouverte dont tous les épisodes sortis sont vus ;
  - sur la fiche d'un film, d'un livre, d'un jeu ou d'un manga sans chapitres, une fois terminé.
- Badge `×2` sur l'épisode ou l'œuvre ; sur la saison, quand tous ses épisodes sortis ont été revus.
- Dates listées pour un épisode et une œuvre.
- « Annuler le dernier » retire la date la plus récente (pour une saison : tous les épisodes marqués à cet instant).
- Décocher un épisode ou réinitialiser la progression efface aussi ses revisionnages.

## Comptage

- Statistiques, profil et Rewind : les revisionnages comptent dans les heures ; dans l'activité par jour aussi, pour les épisodes.
- Rewind : ils comptent dans les épisodes vus de l'année. Statistiques : le nombre d'épisodes vus reste celui des épisodes différents.
- Jamais dans le nombre d'œuvres terminées, les objectifs ou les succès.

Hors périmètre : choisir une date passée, recommencer une série avec sa propre progression, importer les revisionnages de TV Time.
