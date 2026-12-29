import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { tmdbDiscover } from '../../catalog/tmdb'
import { anilistDiscoverAnime, anilistDiscoverManga } from '../../catalog/anilist'
import { igdbDiscover } from '../../catalog/igdb'
import { googleBooksDiscover } from '../../catalog/googleBooks'
import PosterBox from '../ui/PosterBox'
import { pressable } from '../../lib/a11y'

const TMDB_GENRE_TO_ID = {
  Action: 28, Drame: 18, Drama: 18, Comédie: 35, Comedy: 35,
  Horreur: 27, Horror: 27, SF: 878, 'Sci-Fi': 878,
  Animation: 16, Mystère: 9648, Mystery: 9648,
  Thriller: 53, Romance: 10749, Aventure: 12, Adventure: 12,
}
const FALLBACK_TMDB = [18, 28, 35, 878, 27]
// TMDB numérote autrement certains genres des séries ; ceux sans équivalent (horreur, thriller, romance) n'y donnent rien
const TV_GENRE = { 28: 10759, 12: 10759, 878: 10765, 27: null, 53: null, 10749: null }

function topGenres(works, cat) {
  const count = {}
  Object.values(works).filter((w) => w.category === cat).forEach((w) => {
    const g = (w.genre || '').split(/[/,]/)[0].trim()
    if (g) count[g] = (count[g] || 0) + 1
  })
  return Object.entries(count).sort((a, b) => b[1] - a[1]).map(([g]) => g)
}

async function fetchTmdbPool(works, cat) {
  const genres = topGenres(works, cat)
  const forType = (id) => (cat !== 'films' && id in TV_GENRE ? TV_GENRE[id] : id)
  const genreIds = [...new Set([...genres.map((g) => TMDB_GENRE_TO_ID[g]), ...FALLBACK_TMDB].map(forType).filter(Boolean))].slice(0, 5)
  const settled = await Promise.allSettled(genreIds.map((id) => tmdbDiscover(id, cat)))
  const found = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  return [...new Map(found.map((r) => [r.id, r])).values()]
}

async function fetchAnilistPool(works, cat) {
  const genres = topGenres(works, cat).slice(0, 3)
  const fallback = ['Action', 'Drama', 'Fantasy']
  const all = [...new Set([...genres, ...fallback])]
  try {
    const res = cat === 'animes' ? await anilistDiscoverAnime(all) : await anilistDiscoverManga(all)
    return res
  } catch { return [] }
}

async function fetchGamesPool(works) {
  const genres = topGenres(works, 'jeux').slice(0, 2)
  const pool = []
  for (const genre of genres.length ? genres : ['action']) {
    try { const res = await igdbDiscover(genre); for (const r of res) { if (!pool.find((x) => x.id === r.id)) pool.push(r) } } catch { /* skip */ }
    if (pool.length >= 20) break
  }
  return pool
}

async function fetchBooksPool(works) {
  const genres = topGenres(works, 'livres').slice(0, 2)
  const pool = []
  for (const genre of genres.length ? genres : ['fiction']) {
    try { const res = await googleBooksDiscover(genre); for (const r of res) { if (!pool.find((x) => x.id === r.id)) pool.push(r) } } catch { /* skip */ }
    if (pool.length >= 20) break
  }
  return pool
}

function RecoCard({ r, works, onAddWork }) {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const [adding, setAdding] = useState(false)
  const [hovered, setHovered] = useState(false)

  async function handleClick() {
    if (adding) return
    if (works[r.id]) { navigate('/work/' + r.id); return }
    setAdding(true)
    try {
      await onAddWork(r)
      navigate('/work/' + r.id)
    } catch { /* silently ignore */ } finally {
      setAdding(false)
    }
  }

  return (
    <div
      {...pressable(handleClick)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{ flexShrink: 0, width: 110, cursor: adding ? 'wait' : 'pointer', opacity: adding ? 0.6 : 1, transition: 'opacity var(--motion-moderate)' }}
    >
      <div style={{ position: 'relative', width: 110, height: 160, borderRadius: 12, overflow: 'hidden' }}>
        <PosterBox id={r.id} title={r.title} poster={r.poster} width={110} height={160} radius={12} fontSize={32} />
        {hovered && !adding && (
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 10 }}>
            <span style={{ background: 'var(--color-accent-fill)', color: 'var(--color-on-accent)', fontSize: 12, fontWeight: 700, padding: '5px 12px', borderRadius: 20 }}>
              {t('search.add')}
            </span>
          </div>
        )}
        {adding && (
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ fontSize: 18 }}>⏳</span>
          </div>
        )}
      </div>
      <div style={{ marginTop: 7, fontSize: 12.5, fontWeight: 600, lineHeight: 1.3, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{r.title}</div>
      <div style={{ fontSize: 12.5, color: 'var(--color-muted-3)', marginTop: 2 }}>{r.year}</div>
    </div>
  )
}

function RecoSection({ title, pool, works, onAddWork }) {
  const libraryTitles = new Set(Object.values(works).map((w) => w.title?.toLowerCase().trim()).filter(Boolean))
  const visible = pool.filter((r) => !works[r.id] && !libraryTitles.has(r.title?.toLowerCase().trim())).slice(0, 12)
  if (visible.length === 0) return null
  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 18, marginBottom: 12 }}>{title}</div>
      <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8 }}>
        {visible.map((r) => <RecoCard key={r.id} r={r} works={works} onAddWork={onAddWork} />)}
      </div>
    </div>
  )
}

const CATS = ['films', 'series', 'animes', 'mangas', 'jeux', 'livres']
// Gardées jusqu'au rechargement de la page, tant que les genres préférés et la langue ne changent pas
let cached = { key: null, pools: null }

export default function RecoRow({ works, onAddWork }) {
  const { t, i18n } = useTranslation()
  const [pools, setPools] = useState({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const key = JSON.stringify([i18n.language, ...CATS.map((c) => topGenres(works, c).slice(0, 5))])
    if (cached.key === key) { setPools(cached.pools); setLoading(false); return }
    let cancelled = false
    Promise.all([
      fetchTmdbPool(works, 'films'),
      fetchTmdbPool(works, 'series'),
      fetchAnilistPool(works, 'animes'),
      fetchAnilistPool(works, 'mangas'),
      fetchGamesPool(works),
      fetchBooksPool(works),
    ]).then(([films, series, animes, mangas, jeux, livres]) => {
      const next = { films, series, animes, mangas, jeux, livres }
      if (Object.values(next).every((p) => p.length)) cached = { key, pools: next } // une source en panne sera redemandée
      if (!cancelled) { setPools(next); setLoading(false) }
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recommandations calculées à l'ouverture, pas à chaque changement de la bibliothèque
  }, [])

  if (loading) return (
    <div style={{ marginBottom: 28 }}>
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 20, marginBottom: 14 }}>{t('dashboard.recos')}</div>
      <div style={{ fontSize: 13, color: 'var(--color-muted-3)' }}>…</div>
    </div>
  )

  const hasAny = CATS.some((c) => (pools[c] || []).filter((r) => !works[r.id]).length > 0)
  if (!hasAny) return null

  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 20, marginBottom: 18 }}>{t('dashboard.recos')}</div>
      {CATS.map((cat) => (
        <RecoSection key={cat} title={t('cat.' + cat)} pool={pools[cat] || []} works={works} onAddWork={onAddWork} />
      ))}
    </div>
  )
}
