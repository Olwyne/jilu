import { http } from './http.js'

// shortcut: 100 sorties par artiste et 100 titres par sortie, paginer si une discographie est tronquée
const LIMIT = 100
// shortcut: 5 appels puis 500 ms de pause (quota Deezer d'environ 50 requêtes / 5 s, non vérifié)
const GROUP = 5
const PAUSE_MS = 500
const KINDS = ['album', 'ep', 'single']

const get = (path, params) => http(`/api/deezer?${new URLSearchParams({ path, ...params })}`)

async function getData(path, params) {
  const res = await get(path, params)
  if (!res.ok) throw new Error(`deezer ${res.status}`)
  return (await res.json()).data || []
}

const toWork = (a) => ({
  source: 'deezer',
  sourceId: String(a.id),
  id: `deezer-${a.id}`,
  title: a.name,
  category: 'musique',
  genre: 'Divers',
  year: null,
  overview: '',
  poster: a.picture_medium || null,
  release: null,
  seasons: null,
})

export async function deezerSearch(query) {
  return (await getData('/search/artist', { q: query })).map(toWork)
}

// L'artiste est la série, chaque sortie une saison, chaque titre un épisode
export async function deezerGetWork(artistId) {
  const res = await get(`/artist/${artistId}`)
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`deezer ${res.status}`)
  const artist = await res.json()

  const releases = (await getData(`/artist/${artistId}/albums`, { limit: LIMIT }))
    .filter((a) => KINDS.includes(a.record_type))
    .map((a) => ({ ...a, release: Date.parse(a.release_date) || null }))
    .sort((a, b) => (a.release ?? Infinity) - (b.release ?? Infinity))

  const seasons = []
  for (let i = 0; i < releases.length; i += GROUP) {
    if (i) await new Promise((r) => setTimeout(r, PAUSE_MS))
    seasons.push(...await Promise.all(releases.slice(i, i + GROUP).map(async (album) => ({
      // Identifiant de l'album et non son rang : la progression est enregistrée par « saison-titre »
      n: album.id,
      name: album.title,
      release: album.release,
      // Rang dans la liste : track_position repart à 1 à chaque disque
      episodes: (await getData(`/album/${album.id}/tracks`, { limit: LIMIT }))
        .map((t, j) => ({ n: j + 1, title: t.title, air: album.release ?? Infinity })),
    }))))
  }
  return { ...toWork(artist), seasons }
}
