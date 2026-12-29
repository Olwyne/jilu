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
    else if (w.status !== data.works[id].status) touch(id).status = w.status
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

// store : { writeLibrary, createCatalogDocs } fournis par useAppData
export function useImport(data, { writeLibrary, createCatalogDocs }) {
  // Œuvres trouvées sur TMDB : fiches partagées créées par le serveur ; puis bibliothèque (une écriture par œuvre)
  async function saveImport(maps, onStatus, failed) {
    await writeLibrary(await prepareImport(data, maps, {
      createCatalogDocs: (ids) => createCatalogDocs(ids, { onProgress: (done, total) => onStatus(i18n.t('import.catalog', { done, total })) }),
      failed,
    }))
  }

  async function importTVTime(onStatus, onFailed) {
    const file = await pickFile('.zip')
    if (!file) return
    onStatus(i18n.t('import.reading'))
    try {
      const zip = await loadZip(file)

      // Followed + special status
      const followedNames = new Set()
      const forLaterNames = new Set()
      const favoriteNames = new Set()
      const followedFile = zip.file('followed_tv_show.csv')
      if (followedFile) parseCSV(await followedFile.async('string')).forEach(r => { if (r.tv_show_name) followedNames.add(r.tv_show_name) })
      const specialFile = zip.file('user_show_special_status.csv')
      if (specialFile) parseCSV(await specialFile.async('string')).forEach(r => {
        if (r.status === 'for_later' && r.tv_show_name) forLaterNames.add(r.tv_show_name)
        if (r.status === 'favorite' && r.tv_show_name) favoriteNames.add(r.tv_show_name)
      })

      // Tracking history
      onStatus(i18n.t('import.analyzing'))
      const trackFile = zip.file('tracking-prod-records-v2.csv')
      if (!trackFile) { onStatus(i18n.t('import.missingTracking')); return }
      const showData = new Map()
      parseCSV(await trackFile.async('string')).forEach(r => {
        const name = r.series_name; if (!name) return
        if (followedNames.size && !followedNames.has(name)) return
        const sNum = parseInt(r.s_no), eNum = parseInt(r.ep_no)
        if (isNaN(sNum) || isNaN(eNum) || sNum < 1 || eNum < 1) return
        const watchedAt = r.created_at ? new Date(r.created_at).getTime() : Date.now()
        if (!showData.has(name)) showData.set(name, { seasons: new Map() })
        const sd = showData.get(name)
        if (!sd.seasons.has(sNum)) sd.seasons.set(sNum, new Map())
        const sm = sd.seasons.get(sNum)
        if (!sm.has(eNum)) sm.set(eNum, { watchedAt })
      })

      // Ratings
      const ratingByNorm = new Map()
      const rateFile = zip.file('tv_show_rate.csv')
      if (rateFile) parseCSV(await rateFile.async('string')).forEach(r => {
        const rt = Math.round(parseFloat(r.rating))
        if (!isNaN(rt) && rt >= 1 && rt <= 5) ratingByNorm.set(norm(r.tv_show_name), rt)
      })

      const watched = { ...data.watched }
      const ratings = { ...data.ratings }
      const works = { ...data.works }
      const favorites = { ...(data.favorites || {}) }
      const failed = []
      let newImports = 0, totalEps = 0

      const applyEps = (workId, tvData, nName) => {
        tvData.seasons.forEach((epMap, sNum) => {
          epMap.forEach(({ watchedAt }, eNum) => {
            const key = workId + '-' + sNum + '-' + eNum
            if (!watched[key]) { watched[key] = watchedAt; totalEps++ }
          })
          const r = ratingByNorm.get(nName)
          if (r && !ratings['s:' + workId + '-' + sNum]) ratings['s:' + workId + '-' + sNum] = r
        })
      }

      const showNames = Array.from(showData.keys())
      const existingByTmdb = new Map(Object.values(works).filter(w => w.tmdbId).map(w => [w.tmdbId, w]))

      for (let i = 0; i < showNames.length; i += BATCH) {
        onStatus(i18n.t('import.searchTmdb', { done: Math.min(i + BATCH, showNames.length), total: showNames.length }))
        await Promise.all(showNames.slice(i, i + BATCH).map(async showName => {
          const tvData = showData.get(showName)
          const nName = norm(showName)
          try {
            const { results } = await tmdbFetch('/search/tv', { query: showName, language: 'fr-FR', page: 1 })
            const hit = results?.[0]; if (!hit) { failed.push(showName); return }
            const tmdbId = String(hit.id)
            const workId = `tmdb-tv-${hit.id}`
            // par id aussi : les œuvres ajoutées par la recherche n'ont pas de champ tmdbId
            const existing = existingByTmdb.get(tmdbId) || works[workId]
            if (existing) { applyEps(existing.id, tvData, nName); return }
            const year = hit.first_air_date ? parseInt(hit.first_air_date.slice(0, 4)) : 0
            const isAnime = (hit.genre_ids || []).includes(16) && (hit.origin_country || []).includes('JP')
            const seasons = Array.from(tvData.seasons.entries()).sort(([a], [b]) => a - b).map(([sNum, epMap]) => ({
              n: sNum, name: null,
              episodes: Array.from(epMap.entries()).sort(([a], [b]) => a - b).map(([eNum, { watchedAt }]) => ({ n: eNum, title: 'Épisode ' + eNum, air: watchedAt }))
            }))
            const newWork = {
              id: workId, source: 'tmdb', sourceId: hit.id, tmdbId,
              title: hit.name || showName, category: isAnime ? 'animes' : 'series',
              genre: GENRES_TV[hit.genre_ids?.[0]] || 'Série', year,
              status: forLaterNames.has(showName) ? 'a_voir' : 'en_cours',
              overview: hit.overview || '',
              poster: hit.poster_path ? `https://image.tmdb.org/t/p/w300${hit.poster_path}` : null,
              seasons, added: Date.now()
            }
            works[workId] = newWork
            existingByTmdb.set(tmdbId, newWork)
            applyEps(workId, tvData, nName)
            if (favoriteNames.has(showName)) favorites[workId] = true
            newImports++
          } catch (e) { console.warn('Import série:', showName, e.message); failed.push(showName) }
        }))
        await new Promise(r => setTimeout(r, 150))
      }

      // Movies
      const movieFile = zip.file('tracking-prod-records.csv')
      let newMovies = 0
      if (movieFile) {
        const movieData = new Map()
        parseCSV(await movieFile.async('string')).forEach(r => {
          const name = r.movie_name?.trim(); if (!name) return
          const ts = r.created_at ? new Date(r.created_at).getTime() : Date.now()
          if (!movieData.has(name) || movieData.get(name) > ts) movieData.set(name, ts)
        })
        const movieNames = Array.from(movieData.keys())
        for (let i = 0; i < movieNames.length; i += BATCH) {
          onStatus(i18n.t('import.moviesTmdb', { done: Math.min(i + BATCH, movieNames.length), total: movieNames.length }))
          await Promise.all(movieNames.slice(i, i + BATCH).map(async movieName => {
            const watchedAt = movieData.get(movieName)
            try {
              const { results } = await tmdbFetch('/search/movie', { query: movieName, language: 'fr-FR', page: 1 })
              const hit = results?.[0]; if (!hit) { failed.push(movieName); return }
              const workId = `tmdb-movie-${hit.id}`
              if (works[workId]) return
              works[workId] = {
                id: workId, source: 'tmdb', sourceId: hit.id, tmdbId: 'm' + hit.id,
                title: hit.title || movieName, category: 'films',
                genre: GENRES_MOVIE[hit.genre_ids?.[0]] || 'Film',
                year: hit.release_date ? parseInt(hit.release_date.slice(0, 4)) : 0,
                status: 'termine', overview: hit.overview || '',
                poster: hit.poster_path ? `https://image.tmdb.org/t/p/w300${hit.poster_path}` : null,
                seasons: null, release: watchedAt, added: Date.now()
              }
              newMovies++
            } catch (e) { console.warn('Import film:', movieName, e.message); failed.push(movieName) }
          }))
          await new Promise(r => setTimeout(r, 150))
        }
      }

      await saveImport({ works, watched, ratings, favorites }, onStatus, failed)
      if (onFailed && failed.length > 0) onFailed(failed)
      onStatus(i18n.t('import.done', { series: i18n.t('import.nSeries', { count: newImports }), episodes: i18n.t('import.nEpisodes', { count: totalEps }), movies: i18n.t('import.nMovies', { count: newMovies }) }))
    } catch (e) { onStatus(i18n.t('import.error', { message: e.message })) }
  }

  async function importTVTimeOut(onStatus, onFailed) {
    const file = await pickFile('.zip')
    if (!file) return
    onStatus(i18n.t('import.reading'))
    const STATUS_MAP = { up_to_date: 'en_cours', continuing: 'en_cours', watch_later: 'a_voir', not_started_yet: 'a_voir', stopped: 'abandonne' }
    try {
      const zip = await loadZip(file)
      const seriesJsonFile = zip.file(/^tvtime-series-.*\.json$/)[0]
      if (!seriesJsonFile) { onStatus(i18n.t('import.missingSeries')); return }

      const watched = { ...data.watched }
      const works = { ...data.works }
      const ratings = { ...data.ratings }
      const favorites = { ...(data.favorites || {}) }
      const failed = []
      const existingByTmdb = new Map(Object.values(works).filter(w => w.tmdbId).map(w => [w.tmdbId, w]))
      let newImports = 0, totalEps = 0, newMovies = 0

      const series = JSON.parse(await seriesJsonFile.async('string'))
      for (let i = 0; i < series.length; i += BATCH) {
        onStatus(i18n.t('import.seriesProgress', { done: Math.min(i + BATCH, series.length), total: series.length }))
        await Promise.all(series.slice(i, i + BATCH).map(async show => {
          const tvdbId = show.id?.tvdb
          try {
            let hit = null
            if (tvdbId) {
              const d = await tmdbFetch(`/find/${tvdbId}`, { external_source: 'tvdb_id', language: 'fr-FR' })
              hit = (d.tv_results || [])[0]
            }
            const title = hit?.name || show.title; if (!title) return
            const workId = hit ? `tmdb-tv-${hit.id}` : slug(title)
            if (!workId) return
            const tmdbId = hit ? String(hit.id) : null
            let work = (tmdbId && existingByTmdb.get(tmdbId)) || works[workId]
            if (!work) {
              const isAnime = hit && (hit.genre_ids || []).includes(16) && (hit.origin_country || []).includes('JP')
              const seasons = (show.seasons || []).map(s => ({
                n: s.number, name: null,
                episodes: (s.episodes || []).map(e => ({ n: e.number, title: e.name || ('Épisode ' + e.number), air: e.watched_at ? new Date(e.watched_at).getTime() : Date.now() }))
              }))
              work = {
                id: workId, source: 'tmdb', sourceId: hit?.id, tmdbId,
                title, category: isAnime ? 'animes' : 'series',
                genre: GENRES_TV[hit?.genre_ids?.[0]] || 'Série',
                year: hit ? parseInt((hit.first_air_date || '').slice(0, 4)) || 0 : 0,
                status: STATUS_MAP[show.status] || 'en_cours',
                overview: hit?.overview || '',
                poster: hit?.poster_path ? `https://image.tmdb.org/t/p/w300${hit.poster_path}` : null,
                seasons, added: Date.now()
              }
              works[workId] = work
              if (tmdbId) existingByTmdb.set(tmdbId, work)
              newImports++
            }
            if (show.is_favorite) favorites[work.id] = true
            ;(show.seasons || []).forEach(s => (s.episodes || []).forEach(e => {
              if (!e.is_watched) return
              const key = work.id + '-' + s.number + '-' + e.number
              const ts = e.watched_at ? new Date(e.watched_at).getTime() : Date.now()
              if (!watched[key]) { watched[key] = ts; totalEps++ }
            }))
          } catch (e) { console.warn('Import Out série:', show.title, e.message); failed.push(show.title || String(show.id?.tvdb || '?')) }
        }))
        await new Promise(r => setTimeout(r, 150))
      }

      const moviesFile = zip.file(/^tvtime-movies-.*\.json$/)[0]
      if (moviesFile) {
        const movies = JSON.parse(await moviesFile.async('string'))
        for (let i = 0; i < movies.length; i += BATCH) {
          onStatus(i18n.t('import.moviesProgress', { done: Math.min(i + BATCH, movies.length), total: movies.length }))
          await Promise.all(movies.slice(i, i + BATCH).map(async movie => {
            const imdbId = movie.id?.imdb
            try {
              let hit = null
              if (imdbId) {
                const d = await tmdbFetch(`/find/${imdbId}`, { external_source: 'imdb_id', language: 'fr-FR' })
                hit = (d.movie_results || [])[0]
              }
              if (!hit && movie.title) {
                const d = await tmdbFetch('/search/movie', { query: movie.title, language: 'fr-FR' })
                hit = d.results?.[0]
              }
              const title = hit?.title || movie.title; if (!title) return
              const workId = hit ? `tmdb-movie-${hit.id}` : slug(title)
              if (!workId || works[workId]) return
              const watchedAt = movie.watched_at ? new Date(movie.watched_at).getTime() : Date.now()
              works[workId] = {
                id: workId, source: 'tmdb', sourceId: hit?.id, tmdbId: hit ? 'm' + hit.id : null,
                title, category: 'films',
                genre: GENRES_MOVIE[hit?.genre_ids?.[0]] || 'Film',
                year: hit ? parseInt((hit.release_date || '').slice(0, 4)) || 0 : movie.year || 0,
                status: 'termine', overview: hit?.overview || '',
                poster: hit?.poster_path ? `https://image.tmdb.org/t/p/w300${hit.poster_path}` : null,
                seasons: null, release: watchedAt, added: Date.now()
              }
              newMovies++
            } catch (e) { console.warn('Import Out film:', movie.title, e.message); failed.push(movie.title || String(movie.id?.imdb || '?')) }
          }))
          await new Promise(r => setTimeout(r, 150))
        }
      }

      await saveImport({ works, watched, ratings, favorites }, onStatus, failed)
      if (onFailed && failed.length > 0) onFailed(failed)
      onStatus(i18n.t('import.done', { series: i18n.t('import.nSeries', { count: newImports }), episodes: i18n.t('import.nEpisodes', { count: totalEps }), movies: i18n.t('import.nMovies', { count: newMovies }) }))
    } catch (e) { onStatus(i18n.t('import.error', { message: e.message })) }
  }

  return { importTVTime, importTVTimeOut }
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
