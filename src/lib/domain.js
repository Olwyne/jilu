export const DAY = 86400000

export const CAT = {
  series: 'Séries', films: 'Films', animes: 'Animés',
  livres: 'Livres', jeux: 'Jeux vidéo', musique: 'Musique'
}

// Theme variables, not hex: each theme supplies values that pass AA for text on its own background.
export const STATUS = {
  a_voir: { label: 'À voir', color: 'var(--color-accent)' },
  en_cours: { label: 'En cours', color: 'var(--color-blue)' },
  termine: { label: 'Terminé', color: 'var(--color-green)' },
  abandonne: { label: 'Abandonné', color: 'var(--color-muted)' }
}

const TERM = {
  series: { season: 'Saison', ep: 'Épisode', unit: 'épisodes', verb: 'Diffusé' },
  animes: { season: 'Saison', ep: 'Épisode', unit: 'épisodes', verb: 'Diffusé' },
  musique: { season: 'Album', ep: 'Titre', unit: 'titres', verb: 'Sorti' },
  livres: { season: 'Tome', ep: 'Chapitre', unit: 'chapitres', verb: 'Publié' }
}

export function term(cat) { return TERM[cat] || TERM.series }

export function hash(s) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h
}

export function initials(t) {
  const clean = t.replace(/[:\-–].*$/, '').trim().split(/\s+/)
  if (clean.length === 1) return clean[0].slice(0, 2).toUpperCase()
  return (clean[0][0] + clean[1][0]).toUpperCase()
}

function monthsFR() {
  return ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
}

export function fmtDate(ts) {
  const d = new Date(ts)
  return d.getDate() + ' ' + monthsFR()[d.getMonth()]
}

export function relText(ts, now, lang = 'fr') {
  const diff = Math.round((ts - now) / DAY)
  const l = lang.split('-')[0]
  const rtf = new Intl.RelativeTimeFormat(l, { numeric: 'auto' })
  if (Math.abs(diff) < 7) return rtf.format(diff, 'day')
  if (Math.abs(diff) < 30) return rtf.format(Math.round(diff / 7), 'week')
  return new Intl.DateTimeFormat(l, { day: 'numeric', month: 'short' }).format(new Date(ts))
}

export function localizedTitle(work, lang) {
  const code = lang?.startsWith('fr') ? 'fr' : 'en'
  return work.titles?.[code] || work.title
}

export function localizedPoster(work, lang) {
  const code = lang?.startsWith('fr') ? 'fr' : 'en'
  return work.posters?.[code] || work.poster
}

export function epTotals(work, watched) {
  if (!work.seasons) return { total: 0, watchedCount: 0 }
  let total = 0, watchedCount = 0
  work.seasons.forEach((s) => s.episodes.forEach((e) => {
    total++
    if (watched[`${work.id}-${s.n}-${e.n}`]) watchedCount++
  }))
  return { total, watchedCount }
}

// Translucent wash of a CSS colour (works with theme variables, unlike appending an alpha byte to hex).
export const tint = (color, pct) => `color-mix(in srgb, ${color} ${pct}%, transparent)`

// « 2 h 5 min », « 48 minutes », « 1 an 3 mois… » : le même texte sur le profil et sur les statistiques
export function formatWatchTime(totalMins, t) {
  let m = totalMins
  const parts = []
  for (const [unit, size] of [['year', 525600], ['month', 43200], ['day', 1440], ['hour', 60]]) {
    const n = Math.floor(m / size); m %= size
    if (n) parts.push(t('duration.' + unit, { count: n }))
  }
  if (m || !parts.length) parts.push(t('duration.minute', { count: m }))
  return parts.join(' ')
}

// Musique : le numéro de saison est l'identifiant Deezer de l'album, on affiche son nom
export const seasonLabel = (work, season) => (work?.category === 'musique' ? season.name || '' : `S${season.n}`)

// Musique : pas de statut, on ne rattrape pas toute une discographie, seulement les sorties depuis l'ajout (et le mois qui le précède)
export const isFollowed = (work, ep) => work.category !== 'musique' || ep.air > (work.added || 0) - 30 * DAY

// Badge du calendrier : épisodes sortis et non vus des œuvres en cours, nouveautés non écoutées des artistes déjà écoutés
export const toCatchCount = (works, watched, now) => Object.values(works)
  .filter((w) => w.seasons && (w.category === 'musique'
    ? w.seasons.some((s) => s.episodes.some((e) => watched[`${w.id}-${s.n}-${e.n}`]))
    : w.status === 'en_cours'))
  .reduce((n, w) => n + w.seasons.reduce((m, s) => m + s.episodes.filter((e) => e.air > 0 && e.air <= now && isFollowed(w, e) && !watched[`${w.id}-${s.n}-${e.n}`]).length, 0), 0)
