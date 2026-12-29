import i18n from '../i18n/index.js'
import { assignRatings } from '../data/libraryDocs.js'
import { tmdbFetch } from '../catalog/tmdb.js'

const GENRES_TV = { 10759: 'Action/Aventure', 16: 'Animation', 35: 'Comédie', 80: 'Crime', 99: 'Documentaire', 18: 'Drame', 10751: 'Famille', 10762: 'Enfants', 9648: 'Mystère', 10765: 'SF & Fantastique', 10764: 'Réalité', 10766: 'Feuilleton', 37: 'Western', 10768: 'Guerre & Politique' }
const GENRES_MOVIE = { 28: 'Action', 12: 'Aventure', 16: 'Animation', 35: 'Comédie', 80: 'Crime', 99: 'Documentaire', 18: 'Drame', 10751: 'Famille', 14: 'Fantastique', 36: 'Histoire', 27: 'Horreur', 10402: 'Musique', 9648: 'Mystère', 10749: 'Romance', 878: 'Science-Fiction', 53: 'Thriller', 10752: 'Guerre', 37: 'Western' }
const BATCH = 5
const norm = s => (s || '').toLowerCase().replace(/[éèêë]/g, 'e').replace(/[àâä]/g, 'a').replace(/[ùûü]/g, 'u').replace(/[îï]/g, 'i').replace(/[ôö]/g, 'o').replace(/[^a-z0-9]/g, '')
const slug = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const MAX_IMPORT_BYTES = 200 * 1024 * 1024 // garde-fou contre les archives piégées (zip bomb)

async function loadZip(file) {
  if (file.size > 50 * 1024 * 1024) throw new Error(i18n.t('import.tooBig'))
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(file)
  let total = 0
  zip.forEach((_, entry) => { total += entry._data?.uncompressedSize || 0 })
  if (total > MAX_IMPORT_BYTES) throw new Error(i18n.t('import.zipTooBig'))
  return zip
}

// Champs entre guillemets : peuvent contenir virgules, retours à la ligne et guillemets doublés
export function parseCSV(text) {
  const src = text.trim()
  const rows = [[]]
  let cur = '', inQ = false
  const endField = () => { rows[rows.length - 1].push(cur.trim()); cur = '' }
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (inQ) {
      if (ch !== '"') cur += ch
      else if (src[i + 1] === '"') { cur += '"'; i++ }
      else inQ = false
    }
    else if (ch === '"' && !cur.trim()) { cur = ''; inQ = true }
    else if (ch === ',') endField()
    else if (ch === '\n') { endField(); rows.push([]) }
    else cur += ch
  }
  endField()
  const [hdr, ...lines] = rows
  return lines.filter(vals => vals.some(Boolean)).map(vals => Object.fromEntries(hdr.map((h, i) => [h, vals[i] || ''])))
}

// Statut déduit de la progression ; remplace l'œuvre par une copie (ne jamais modifier les données affichées)
function autoStatus(works, watched) {
  Object.values(works).forEach(w => {
    if (!w.seasons || w.status === 'abandonne') return
    const total = w.seasons.reduce((n, s) => n + s.episodes.length, 0)
    if (total === 0) return
    const seen = w.seasons.reduce((n, s) => n + s.episodes.filter(e => watched[`${w.id}-${s.n}-${e.n}`]).length, 0)
    if (seen === 0) return
    const status = seen >= total ? (w.ended === false ? 'en_cours' : 'termine') : 'en_cours'
    if (status !== w.status) works[w.id] = { ...w, status }
  })
}

// Ce que l'import ajoute, en opérations explicites pour writeLibrary (un import n'enlève jamais rien)
export function importOps(data, { works, watched, ratings, favorites }) {
  const add = {}
  const set = {}
  const watchedDocs = {}
  const newRatings = {}
  const newFavorites = {}
  const touch = (id) => (set[id] ||= {})
  for (const [id, w] of Object.entries(works)) {
    if (!data.works[id]) add[id] = w
    else {
      if (w.status !== data.works[id].status) touch(id).status = w.status
      if (w.finishedAt && !data.works[id].finishedAt) touch(id).finishedAt = w.finishedAt
    }
  }
  for (const [key, ts] of Object.entries(watched)) {
    if (data.watched[key]) continue
    const id = key.split('-').slice(0, -2).join('-')
    const sub = key.split('-').slice(-2).join('-')
    if (add[id]) (watchedDocs[id] ||= {})[sub] = ts
    else if (data.works[id]) touch(id)[`eps.${sub}`] = ts
  }
  const ids = Object.keys(works)
  for (const [key, value] of Object.entries(ratings)) {
    if (data.ratings[key] === value) continue
    const [id, subs] = Object.entries(assignRatings({ [key]: value }, ids).byWork)[0] || []
    if (!id) continue
    if (add[id]) newRatings[key] = value
    else for (const sub of Object.keys(subs)) touch(id)[`ratings.${sub}`] = value
  }
  for (const id of Object.keys(favorites)) {
    if (data.favorites?.[id]) continue
    if (add[id]) newFavorites[id] = true
    else if (data.works[id]) touch(id).favorite = true
  }
  return { add, set, extras: { watchedDocs, main: { ratings: newRatings, favorites: newFavorites } } }
}

// Fiches partagées créées par le serveur, puis statut déduit des vraies saisons (l'historique importé ne contient que les épisodes vus : tout serait « terminé »). Sans fiche, l'œuvre n'est pas ajoutée et son titre va dans `failed`.
export async function prepareImport(data, { works, watched, ratings, favorites }, { createCatalogDocs, failed = [] }) {
  const sourced = Object.values(works).filter((w) => !data.works[w.id] && w.source && w.sourceId != null).map((w) => w.id)
  const shared = sourced.length ? await createCatalogDocs(sourced) : {}
  for (const id of sourced) {
    if (shared[id]) works[id] = { ...works[id], seasons: shared[id].seasons, ended: shared[id].ended }
    else { failed.push(works[id].title); delete works[id] }
  }
  autoStatus(works, watched)
  return importOps(data, { works, watched, ratings, favorites })
}

// --- Lecture des deux formats d'export TV Time ---
// Chacun donne { shows, movies, progress } : `find` cherche l'œuvre sur TMDB, `label` la nomme si elle échoue.
const time = (date) => (date ? new Date(date).getTime() : Date.now())
const inFrench = (path, params) => tmdbFetch(path, { language: 'fr-FR', ...params })

async function searchByName(kind, name) {
  const { results } = await inFrench(`/search/${kind}`, { query: name })
  if (!results?.[0]) throw new Error('introuvable') // sans fiche TMDB, ce format ne donne qu'un nom : rien à importer
  return results[0]
}

// Export RGPD : plusieurs CSV, les œuvres n'y ont qu'un nom
async function readGdpr(zip, onStatus) {
  const rows = async (name) => { const f = zip.file(name); return f ? parseCSV(await f.async('string')) : [] }
  const named = (list, status) => new Set(list.filter(r => r.tv_show_name && (!status || r.status === status)).map(r => r.tv_show_name))
  const followed = named(await rows('followed_tv_show.csv'))
  const special = await rows('user_show_special_status.csv')
  const forLater = named(special, 'for_later'), favorite = named(special, 'favorite')

  onStatus(i18n.t('import.analyzing'))
  if (!zip.file('tracking-prod-records-v2.csv')) { onStatus(i18n.t('import.missingTracking')); return null }
  const history = new Map() // série -> saison -> épisode -> date
  for (const r of await rows('tracking-prod-records-v2.csv')) {
    const name = r.series_name
    if (!name || (followed.size && !followed.has(name))) continue
    const sNum = parseInt(r.s_no), eNum = parseInt(r.ep_no)
    if (isNaN(sNum) || isNaN(eNum) || sNum < 1 || eNum < 1) continue
    if (!history.has(name)) history.set(name, new Map())
    const seasons = history.get(name)
    if (!seasons.has(sNum)) seasons.set(sNum, new Map())
    if (!seasons.get(sNum).has(eNum)) seasons.get(sNum).set(eNum, time(r.created_at))
  }

  const ratings = new Map()
  for (const r of await rows('tv_show_rate.csv')) {
    const rt = Math.round(parseFloat(r.rating))
    if (rt >= 1 && rt <= 5) ratings.set(norm(r.tv_show_name), rt)
  }

  const firstSeen = new Map()
  for (const r of await rows('tracking-prod-records.csv')) {
    const name = r.movie_name?.trim(); if (!name) continue
    const ts = r.created_at ? time(r.created_at) : undefined // sans date, ne pas inventer un visionnage aujourd'hui
    if (!firstSeen.get(name) || firstSeen.get(name) > ts) firstSeen.set(name, ts)
  }

  const byNumber = ([x], [y]) => x - y
  return {
    progress: ['import.searchTmdb', 'import.moviesTmdb'],
    shows: [...history].map(([name, seasons]) => ({
      label: name, title: name, find: () => searchByName('tv', name),
      status: forLater.has(name) ? 'a_voir' : 'en_cours', favorite: favorite.has(name), rating: ratings.get(norm(name)),
      seasons: [...seasons].sort(byNumber).map(([n, eps]) => ({ n, name: null, episodes: [...eps].sort(byNumber).map(([e, ts]) => ({ n: e, title: 'Épisode ' + e, air: ts })) })),
      watched: [...seasons].flatMap(([n, eps]) => [...eps].map(([e, ts]) => [`${n}-${e}`, ts])),
    })),
    movies: [...firstSeen].map(([name, watchedAt]) => ({ label: name, title: name, watchedAt, find: () => searchByName('movie', name) })),
  }
}

// Export « TV Time Out » : JSON avec identifiants tvdb/imdb ; une œuvre sans correspondance est gardée comme fiche locale
const OUT_STATUS = { up_to_date: 'en_cours', continuing: 'en_cours', watch_later: 'a_voir', not_started_yet: 'a_voir', stopped: 'abandonne' }

async function readTVTimeOut(zip, onStatus) {
  const json = async (pattern) => { const f = zip.file(pattern)[0]; return f && JSON.parse(await f.async('string')) }
  const series = await json(/^tvtime-series-.*\.json$/)
  if (!series) { onStatus(i18n.t('import.missingSeries')); return null }
  const movies = await json(/^tvtime-movies-.*\.json$/) || []
  return {
    progress: ['import.seriesProgress', 'import.moviesProgress'],
    shows: series.map(show => ({
      label: show.title || String(show.id?.tvdb || '?'), title: show.title,
      find: async () => show.id?.tvdb && (await inFrench(`/find/${show.id.tvdb}`, { external_source: 'tvdb_id' })).tv_results?.[0],
      status: OUT_STATUS[show.status] || 'en_cours', favorite: show.is_favorite,
      seasons: (show.seasons || []).map(s => ({ n: s.number, name: null, episodes: (s.episodes || []).map(e => ({ n: e.number, title: e.name || ('Épisode ' + e.number), air: time(e.watched_at) })) })),
      watched: (show.seasons || []).flatMap(s => (s.episodes || []).filter(e => e.is_watched).map(e => [`${s.number}-${e.number}`, time(e.watched_at)])),
    })),
    movies: movies.map(movie => ({
      label: movie.title || String(movie.id?.imdb || '?'), title: movie.title, year: movie.year, watchedAt: movie.watched_at ? time(movie.watched_at) : undefined,
      find: async () => {
        const hit = movie.id?.imdb && (await inFrench(`/find/${movie.id.imdb}`, { external_source: 'imdb_id' })).movie_results?.[0]
        return hit || (movie.title && (await inFrench('/search/movie', { query: movie.title })).results?.[0])
      },
    })),
  }
}

// --- Des œuvres lues aux fiches de l'application ---
const yearOf = (date) => parseInt((date || '').slice(0, 4)) || 0
const fromHit = (hit) => ({
  source: 'tmdb', sourceId: hit?.id, overview: hit?.overview || '',
  poster: hit?.poster_path ? `https://image.tmdb.org/t/p/w300${hit.poster_path}` : null, added: Date.now(),
})

// Quelques recherches à la fois, avec une pause : TMDB limite le débit. Une œuvre en échec n'arrête pas les autres.
async function inBatches(items, onProgress, failed, addItem) {
  for (let i = 0; i < items.length; i += BATCH) {
    onProgress({ done: Math.min(i + BATCH, items.length), total: items.length })
    await Promise.all(items.slice(i, i + BATCH).map(async item => {
      try { addItem(item, await item.find()) } catch (e) { console.warn('Import :', item.label, e.message); failed.push(item.label) }
    }))
    await new Promise(r => setTimeout(r, 150))
  }
}

// store : { writeLibrary, createCatalogDocs } fournis par useAppData
export function useImport(data, { writeLibrary, createCatalogDocs }) {
  async function runImport(read, onStatus, onFailed) {
    const file = await pickFile('.zip')
    if (!file) return
    onStatus(i18n.t('import.reading'))
    try {
      const found = await read(await loadZip(file), onStatus)
      if (!found) return

      const works = { ...data.works }
      const watched = { ...data.watched }
      const ratings = { ...data.ratings }
      const favorites = { ...(data.favorites || {}) }
      const failed = []
      const existingByTmdb = new Map(Object.values(works).filter(w => w.tmdbId).map(w => [w.tmdbId, w]))
      let newShows = 0, newMovies = 0, totalEps = 0

      function addShow(show, hit) {
        const title = hit?.name || show.title
        const id = hit ? `tmdb-tv-${hit.id}` : slug(title)
        if (!id) return
        const tmdbId = hit ? String(hit.id) : null
        // par id aussi : les œuvres ajoutées par la recherche n'ont pas de champ tmdbId
        let work = (tmdbId && existingByTmdb.get(tmdbId)) || works[id]
        if (!work) {
          const isAnime = hit?.genre_ids?.includes(16) && hit.origin_country?.includes('JP')
          work = {
            ...fromHit(hit), id, tmdbId, title, category: isAnime ? 'animes' : 'series',
            genre: GENRES_TV[hit?.genre_ids?.[0]] || 'Série', year: yearOf(hit?.first_air_date),
            status: show.status, seasons: show.seasons,
          }
          works[id] = work
          if (tmdbId) existingByTmdb.set(tmdbId, work)
          newShows++
        }
        if (show.favorite) favorites[work.id] = true
        for (const [ep, ts] of show.watched) {
          const key = `${work.id}-${ep}`
          if (!watched[key]) { watched[key] = ts; totalEps++ }
        }
        if (show.rating) for (const s of show.seasons) ratings[`s:${work.id}-${s.n}`] ||= show.rating
      }

      function addMovie(movie, hit) {
        const title = hit?.title || movie.title
        const id = hit ? `tmdb-movie-${hit.id}` : slug(title)
        if (!id) return
        const known = works[id]
        if (known) {
          // Les premiers imports ne gardaient pas la date : réimporter la complète
          if (known.status === 'termine' && !known.finishedAt && movie.watchedAt) works[id] = { ...known, finishedAt: movie.watchedAt }
          return
        }
        works[id] = {
          ...fromHit(hit), id, tmdbId: hit ? 'm' + hit.id : null, title, category: 'films',
          genre: GENRES_MOVIE[hit?.genre_ids?.[0]] || 'Film', year: hit ? yearOf(hit.release_date) : movie.year || 0,
          status: 'termine', seasons: null, release: movie.watchedAt, finishedAt: movie.watchedAt,
        }
        newMovies++
      }

      const [showsKey, moviesKey] = found.progress
      await inBatches(found.shows, (n) => onStatus(i18n.t(showsKey, n)), failed, addShow)
      await inBatches(found.movies, (n) => onStatus(i18n.t(moviesKey, n)), failed, addMovie)

      // Œuvres trouvées sur TMDB : fiches partagées créées par le serveur ; puis bibliothèque (une écriture par œuvre)
      await writeLibrary(await prepareImport(data, { works, watched, ratings, favorites }, {
        createCatalogDocs: (ids) => createCatalogDocs(ids, { onProgress: (done, total) => onStatus(i18n.t('import.catalog', { done, total })) }),
        failed,
      }))
      if (onFailed && failed.length > 0) onFailed(failed)
      onStatus(i18n.t('import.done', { series: i18n.t('import.nSeries', { count: newShows }), episodes: i18n.t('import.nEpisodes', { count: totalEps }), movies: i18n.t('import.nMovies', { count: newMovies }) }))
    } catch (e) { onStatus(i18n.t('import.error', { message: e.message })) }
  }

  return {
    importTVTime: (onStatus, onFailed) => runImport(readGdpr, onStatus, onFailed),
    importTVTimeOut: (onStatus, onFailed) => runImport(readTVTimeOut, onStatus, onFailed),
  }
}

function pickFile(accept) {
  return new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'; input.accept = accept
    input.onchange = e => resolve(e.target.files[0] || null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}
