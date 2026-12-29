// Bilan d'une année, calculé depuis les données déjà chargées. Fonctions pures.
import { DAY, RUNTIME } from './domain.js'

const BULK_MINUTES = 24 * 60
const CHAPTER_MINUTES = 5 // sert seulement à repérer un cochage en bloc, jamais affiché
const UNIT = { series: 'episodes', animes: 'episodes', mangas: 'chapters', musique: 'tracks' }

const isDate = (ts) => typeof ts === 'number' && ts > 0
const minuteOf = (ts) => Math.floor(ts / 60000)
const yearOf = (ts) => new Date(ts).getFullYear()
// Rang du jour local : deux jours voisins se suivent même quand l'heure change
const dayOf = (ts) => { const d = new Date(ts); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY }

// Tout ce qui est daté : épisodes vus, et œuvres sans épisodes terminées (film, livre, jeu).
// finishes : { id: date de fin } des œuvres terminées, y compris les séries
function collect({ works, watched, rewatch = {} }) {
  const events = []
  const finishes = {}
  for (const w of Object.values(works)) {
    let last = 0
    for (const s of w.seasons || []) {
      for (const e of s.episodes) {
        const first = watched[`${w.id}-${s.n}-${e.n}`]
        if (!first) continue
        for (const ts of [first, ...(rewatch[w.id]?.[`${s.n}-${e.n}`] || [])]) {
          if (isDate(ts)) events.push({ id: w.id, ts, unit: UNIT[w.category], minutes: RUNTIME[w.category] || 0, weight: RUNTIME[w.category] || CHAPTER_MINUTES })
        }
        if (isDate(first)) last = Math.max(last, first)
      }
    }
    if (w.status !== 'termine') continue
    const whole = (ts) => events.push({ id: w.id, ts, minutes: RUNTIME[w.category] || 0, weight: RUNTIME[w.category] || 0 })
    if (!w.seasons?.length) (rewatch[w.id]?.w || []).forEach(whole) // revu : du temps, pas une œuvre terminée de plus
    // Séries importées : pas de date de fin, le dernier épisode vu la donne
    const end = isDate(w.finishedAt) ? w.finishedAt : last
    if (!end) continue
    finishes[w.id] = end
    if (!w.seasons?.length) whole(end)
  }
  return { events, finishes }
}

export function rewindYears(data) {
  return [...new Set(collect(data).events.map((e) => yearOf(e.ts)))].sort((a, b) => b - a)
}

// En décembre, l'année en cours ; le reste du temps, la dernière année complète
export function defaultYear(years, now = new Date()) {
  const wanted = now.getMonth() === 11 ? now.getFullYear() : now.getFullYear() - 1
  return years.includes(wanted) ? wanted : years[0]
}

const increment = (counts, key, by = 1) => { counts[key] = (counts[key] || 0) + by }
const ranked = (counts) => Object.entries(counts).sort((a, b) => b[1] - a[1])

export function buildRewind({ works, watched, rewatch, ratings = {} }, year) {
  const { events, finishes } = collect({ works, watched, rewatch })

  // Plus de 24 h de contenu dans la même minute : « Tout marquer » ou import sans dates, pas un visionnage
  const load = {}
  for (const e of events) increment(load, minuteOf(e.ts), e.weight)
  const isBulk = (ts) => load[minuteOf(ts)] > BULK_MINUTES

  const totals = { minutes: 0, episodes: 0, chapters: 0, tracks: 0 }
  const months = Array(12).fill(0)
  const days = new Set()
  const weight = {}
  const count = {}
  const active = new Set()
  let skipped = 0
  for (const e of events) {
    if (yearOf(e.ts) !== year) continue
    if (isBulk(e.ts)) { skipped++; continue }
    totals.minutes += e.minutes
    active.add(e.id)
    if (e.unit) { totals[e.unit]++; increment(weight, e.id, e.weight); increment(count, e.id) }
    months[new Date(e.ts).getMonth()]++
    days.add(dayOf(e.ts))
  }

  const finished = {}
  for (const [id, ts] of Object.entries(finishes)) {
    if (yearOf(ts) !== year || isBulk(ts)) continue
    increment(finished, works[id].category)
    active.add(id)
  }

  let bestStreak = 0
  for (const day of days) {
    if (days.has(day - 1)) continue // seul le premier jour d'une série la mesure
    let length = 1
    while (days.has(day + length)) length++
    bestStreak = Math.max(bestStreak, length)
  }

  const genres = {}
  for (const id of active) for (const g of String(works[id].genre || '').split(/[/,]/)) if (g.trim()) increment(genres, g.trim())

  const peak = Math.max(...months)
  return {
    year, ...totals, finished, months, bestStreak, skipped,
    empty: active.size === 0,
    recordMonth: peak ? months.indexOf(peak) : null,
    topWorks: ranked(weight).slice(0, 5).map(([id]) => ({ id, count: count[id] })),
    topGenres: ranked(genres).slice(0, 5).map(([g]) => g),
    topRated: [...active].map((id) => ({ id, rating: ratings[`w:${id}`] || 0 }))
      .filter((r) => r.rating > 0).sort((a, b) => b.rating - a.rating).slice(0, 5),
  }
}
