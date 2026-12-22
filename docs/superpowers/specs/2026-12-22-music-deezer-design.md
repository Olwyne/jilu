# Musique avec Deezer

Date : 2026-12-22. Statut : en attente d'approbation.

## Intention

Suivre ses écoutes comme on suit ses séries : artiste = série, album = saison, titre = épisode. Priorité donnée : ce qui marche, coûte le moins et se met en place le plus simplement.

## Constat

Le modèle est déjà codé avec Spotify (`src/catalog/spotify.js`), mais l'onglet est désactivé et Spotify répond `403 Active premium subscription required for the owner of the app`.

## Approches

| Source | Pour | Contre |
|---|---|---|
| **Deezer (retenu)** | Gratuit, sans clé ; artistes, photos, pochettes, titres | Relais serveur nécessaire (pas de CORS) |
| iTunes | Gratuit, sans clé | Quota serré, pas de photo d'artiste dans la recherche (non vérifié) |
| Spotify Premium | Code existant conservé | Abonnement payant, restrictions récentes à vérifier |

## Périmètre

- Onglet Musique activé dans la recherche et la bibliothèque.
- Saisons : albums, EP et **singles** (un single = une saison d'un titre). Compilations exclues (choix du constructeur).
- Ordre chronologique, plus ancien en premier.
- Statuts, notes, progression et calendrier : ceux des séries, sans changement.
- Spotify retiré : code, fonction `api/spotify-token.js`, variables d'environnement, CSP, README, PRODUCT.md.

Hors périmètre : extraits audio, playlists, import d'historique d'écoute, dédoublonnage des rééditions.

## Technique

- `api/deezer.js` : relais authentifié, GET seul, liste blanche de chemins (recherche d'artistes, artiste, albums d'un artiste, titres d'un album). Même schéma que `api/tmdb.js`, ajouté à `api/_lib/serverHttp.js`.
- `src/catalog/deezer.js` : remplace `spotify.js`. Identifiant d'œuvre `deezer-<id artiste>`.
- **Numéro de saison = identifiant Deezer de l'album**, pas un rang. La progression est enregistrée par `saison-épisode` : un rang se décalerait à chaque ajout au catalogue et cocherait les mauvais titres.
- Conséquence : pour la musique, afficher le nom de l'album là où l'interface écrit `S{n}` (fiche, liste des saisons, calendrier).
- Numéro de titre = position dans la liste de l'album (la position Deezer repart à 1 à chaque disque).
- `connect-src` (`vercel.json`) et cache des affiches (`vite.config.js`) : ajouter l'hôte d'images Deezer.
- Titres chargés par petits lots pour rester sous le quota Deezer (environ 50 requêtes par 5 secondes, non vérifié). Limite : 100 sorties par artiste.

## Tests

`src/catalog/deezer.test.js` (numérotation stable, singles, disques multiples, compilations exclues) et mise à jour des tests qui citent Spotify.

## Risque ouvert

Les conditions d'usage de l'API Deezer (usage commercial, attribution) n'ont pas été vérifiées. À lire avant mise en production.
