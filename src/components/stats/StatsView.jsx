import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import PosterBox from '../ui/PosterBox'
import { RUNTIME, STATUS, formatWatchTime, seasonLabel } from '../../lib/domain'
import { rewatchMinutes } from '../../lib/rewatch'
import AchievementsGrid from '../ui/AchievementsGrid'
import GoalsSection from './GoalsSection'
import { pressable } from '../../lib/a11y'
import Card from '../ui/Card'
import rewindStyles from '../rewind/Rewind.module.css'

const CAT_COLORS = { series: 'var(--color-blue)', films: 'var(--color-pink)', animes: 'var(--color-accent)', mangas: 'var(--color-orange)', livres: 'var(--color-green)', jeux: 'var(--color-gold)', musique: 'var(--color-muted)' }
const HEAT = ['var(--color-border)', 'var(--heat-1)', 'var(--heat-2)', 'var(--heat-3)', 'var(--heat-4)']
const HEATMAP_WEEKS = 52

function heatLevel(n) {
  if (!n) return 0
  if (n === 1) return 1
  if (n <= 3) return 2
  if (n <= 6) return 3
  return 4
}

const CARD = { padding: 22, borderRadius: 18, background: 'var(--color-surface)', border: '1px solid var(--color-border)' }

export default function StatsView({ works, watched, rewatch, ratings, onOpenWork, isMobile, settings = {}, onSaveSettings }) {
  const { t, i18n } = useTranslation()

  let totalEps = 0, minutes = 0, seriesVues = 0, filmsSeen = 0, animesVus = 0, mangasLus = 0, livresLus = 0, jeuxFinis = 0
  let ratedSum = 0, ratedN = 0
  const catCount = {}, statusCount = { a_voir: 0, en_cours: 0, termine: 0, abandonne: 0 }, genreCount = {}
  const ratingDist = [0, 0, 0, 0, 0]
  const decadeCount = {}
  const dayMap = {}
  const dayWorks = {}
  const [selectedDay, setSelectedDay] = useState(null)
  const totalWorks = Object.values(works).length
  // La musique n'a pas de statut
  const statusTotal = Object.values(works).filter((w) => w.category !== 'musique').length

  Object.values(works).forEach((w) => {
    catCount[w.category] = (catCount[w.category] || 0) + 1
    if (w.category !== 'musique') statusCount[w.status] = (statusCount[w.status] || 0) + 1
    String(w.genre || '').split(/[/,]/).forEach((g) => { g = g.trim(); if (g) genreCount[g] = (genreCount[g] || 0) + 1 })
    const r = ratings[`w:${w.id}`] || 0
    if (r > 0) {
      ratedSum += r; ratedN++
      const idx = Math.round(r) - 1
      if (idx >= 0 && idx < 5) ratingDist[idx]++
    }
    minutes += rewatchMinutes(w, rewatch?.[w.id])
    if (w.category === 'series' && w.status === 'termine') seriesVues++
    if (w.category === 'films' && w.status === 'termine') { filmsSeen++; minutes += 120 }
    if (w.category === 'animes' && w.status === 'termine') animesVus++
    if (w.category === 'mangas' && w.status === 'termine') mangasLus++
    if (w.category === 'livres' && w.status === 'termine') livresLus++
    if (w.category === 'jeux' && w.status === 'termine') jeuxFinis++
    if (w.year) {
      const decade = Math.floor(Number(w.year) / 10) * 10
      decadeCount[decade] = (decadeCount[decade] || 0) + 1
    }
    if (w.seasons) {
      w.seasons.forEach((s) => s.episodes.forEach((e) => {
        const watchedVal = watched[`${w.id}-${s.n}-${e.n}`]
        if (watchedVal) {
          totalEps++; minutes += RUNTIME[w.category] || 42
          for (const watchTs of [watchedVal, ...(rewatch?.[w.id]?.[`${s.n}-${e.n}`] || [])]) {
            if (typeof watchTs !== 'number') continue
            const d = new Date(watchTs)
            const dk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
            dayMap[dk] = (dayMap[dk] || 0) + 1
            if (!dayWorks[dk]) dayWorks[dk] = []
            dayWorks[dk].push({ workId: w.id, sNum: s.n, eNum: e.n })
          }
        }
      }))
    }
  })

  // Arrondir 48 minutes à « 1 h » (ou 20 minutes à « 0 h ») fausse le chiffre : exact sous 10 h, arrondi au-delà
  const watchTime = minutes < 600 ? formatWatchTime(minutes, t) : Math.round(minutes / 60) + ' h'
  const completionRate = statusTotal ? Math.round(((statusCount.termine || 0) / statusTotal) * 100) : 0
  const catMax = Math.max(1, ...Object.values(catCount))
  const topGenres = Object.entries(genreCount).sort((a, b) => b[1] - a[1]).slice(0, 6)
  const gMax = Math.max(1, ...topGenres.map((g) => g[1]))
  const topRated = Object.values(works).filter((w) => (ratings[`w:${w.id}`] || 0) > 0)
    .sort((a, b) => (ratings[`w:${b.id}`] || 0) - (ratings[`w:${a.id}`] || 0)).slice(0, 10)
  const rdMax = Math.max(1, ...ratingDist)
  const sortedDecades = Object.keys(decadeCount).map(Number).sort((a, b) => a - b)
  const decMax = Math.max(1, ...sortedDecades.map((d) => decadeCount[d]))


  // Heatmap grid (26 weeks, Mon-Sun columns)
  const todayDate = new Date(); todayDate.setHours(0, 0, 0, 0)
  const todayDow = (todayDate.getDay() + 6) % 7
  const heatStart = new Date(todayDate)
  heatStart.setDate(heatStart.getDate() - todayDow - (HEATMAP_WEEKS - 1) * 7)
  const heatCols = []
  const cur = new Date(heatStart)
  for (let w = 0; w < HEATMAP_WEEKS; w++) {
    const days = []
    for (let dow = 0; dow < 7; dow++) {
      const key = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`
      days.push({ count: dayMap[key] || 0, month: cur.getMonth(), day: cur.getDate(), dk: key })
      cur.setDate(cur.getDate() + 1)
    }
    heatCols.push({ days, month: days[0].month })
  }
  const monthLabels = heatCols.map((col, i) =>
    (i === 0 || col.month !== heatCols[i - 1].month) ? new Date(2000, col.month, 1).toLocaleDateString(i18n.language, { month: 'short' }) : null
  )

  return (
    <div>
      <Link to="/rewind" className={rewindStyles.entry}>
        <span className={rewindStyles.entryTitle}>{t('route.rewind.title')}</span>
        <span className={rewindStyles.muted}>{t('rewind.entry')}</span>
      </Link>
      {/* Chiffre principal d'abord (le temps passé), puis les quatre repères, puis les compteurs par catégorie dans une seule carte :
          onze cartes identiques ne disaient pas laquelle compte */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginBottom: 14 }}>
        <Card dense pad="md" style={{ flex: '2 1 280px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 44, color: 'var(--color-accent)', lineHeight: 1.05 }}>{watchTime}</div>
          <div style={{ fontSize: 13, color: 'var(--color-muted)', marginTop: 6 }}>{t('stats.watchTime')}</div>
        </Card>
        {[
          [String(totalEps), t('stats.episodesSeen')],
          [String(totalWorks), t('stats.totalLibrary')],
          [completionRate + ' %', t('stats.completionRate')],
          [ratedN ? (ratedSum / ratedN).toFixed(1) : '—', t('stats.avgRating')],
        ].map(([value, label]) => (
          <Card key={label} dense pad="sm" style={{ flex: '1 1 130px' }}>
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 24, color: 'var(--color-text)', lineHeight: 1.1 }}>{value}</div>
            <div style={{ fontSize: 12, color: 'var(--color-muted)', marginTop: 5, lineHeight: 1.3 }}>{label}</div>
          </Card>
        ))}
      </div>

      <Card dense pad="sm" style={{ marginBottom: 30 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(104px, 1fr))', gap: 14 }}>
          {[
            [String(seriesVues), t('stats.seriesWatched')],
            [String(filmsSeen), t('stats.filmsSeen')],
            [String(animesVus), t('stats.animesWatched')],
            [String(mangasLus), t('stats.mangasRead')],
            [String(livresLus), t('stats.livresRead')],
            [String(jeuxFinis), t('stats.gamesFinished')],
          ].map(([value, label]) => (
            <div key={label}>
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 20, color: 'var(--color-text)', lineHeight: 1.1 }}>{value}</div>
              <div style={{ fontSize: 12, color: 'var(--color-muted)', marginTop: 4, lineHeight: 1.3 }}>{label}</div>
            </div>
          ))}
        </div>
      </Card>

      {/* Heatmap + Streak */}
      <div style={{ ...CARD, marginBottom: 30 }}>
        <div style={{ marginBottom: 18 }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 18, margin: '0 0 3px' }}>{t('stats.recentActivity')}</h2>
          <div style={{ fontSize: 12, color: 'var(--color-muted-2)' }}>{t('stats.activityNote')}</div>
        </div>
        {isMobile ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 28px)', gap: 4, justifyContent: 'start' }}>
            {heatCols.slice(-5).flatMap((col) => col.days).map((day, i) => (
              <div
                key={i}
                role={day.count ? 'button' : undefined}
                tabIndex={day.count ? 0 : undefined}
                aria-label={day.count ? t('stats.heatmap.label', { day: day.day, month: day.month + 1, count: day.count }) : undefined}
                onClick={() => day.count && setSelectedDay(selectedDay === day.dk ? null : day.dk)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && day.count && setSelectedDay(selectedDay === day.dk ? null : day.dk)}
                title={day.count ? t('stats.heatmap.label', { day: day.day, month: day.month + 1, count: day.count }) : ''}
                style={{ width: 28, height: 28, borderRadius: 6, background: HEAT[heatLevel(day.count)], cursor: day.count ? 'pointer' : 'default', outline: selectedDay === day.dk ? '2px solid var(--color-accent)' : 'none', outlineOffset: 1 }}
              />
            ))}
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 3, width: '100%' }}>
            {heatCols.map((col, ci) => (
              <div key={ci} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                <div style={{ height: 16, fontSize: 12, color: 'var(--color-muted-3)', overflow: 'hidden' }}>
                  {monthLabels[ci] || ''}
                </div>
                {col.days.map((day, di) => (
                  <div
                    key={di}
                    role={day.count ? 'button' : undefined}
                    tabIndex={day.count ? 0 : undefined}
                    aria-label={day.count ? t('stats.heatmap.label', { day: day.day, month: day.month + 1, count: day.count }) : undefined}
                    onClick={() => day.count && setSelectedDay(selectedDay === day.dk ? null : day.dk)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && day.count && setSelectedDay(selectedDay === day.dk ? null : day.dk)}
                    title={day.count ? t('stats.heatmap.label', { day: day.day, month: day.month + 1, count: day.count }) : ''}
                    style={{ width: '100%', aspectRatio: '1', borderRadius: 2, background: HEAT[heatLevel(day.count)], cursor: day.count ? 'pointer' : 'default', outline: selectedDay === day.dk ? '2px solid var(--color-accent)' : 'none', outlineOffset: 1 }}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
        {selectedDay && dayWorks[selectedDay] && (
          <div style={{ marginTop: 18, borderTop: '1px solid var(--color-border)', paddingTop: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-muted-2)', marginBottom: 12 }}>
              {new Date(selectedDay + 'T12:00:00').toLocaleDateString(t('locale') || 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              {' — '}{t('stats.heatmap.dayCount', { count: dayWorks[selectedDay].length })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {dayWorks[selectedDay].map(({ workId, sNum, eNum }, i) => {
                const w = works[workId]
                if (!w) return null
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onOpenWork(workId)}
                    style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 12, border: '1px solid var(--color-border-btn)', background: 'var(--color-chip-bg)', cursor: 'pointer', textAlign: 'left' }}
                  >
                    <PosterBox id={workId} title={w.title} poster={w.poster} width={32} height={46} radius={6} fontSize={14} />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3 }}>{w.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--color-accent)' }}>{seasonLabel(w, w.seasons?.find((s) => s.n === sNum) || { n: sNum })} · Ep. {eNum}</div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {settings && onSaveSettings && (
        <GoalsSection works={works} settings={settings} onSaveSettings={onSaveSettings} />
      )}

      {/* Achievements */}
      <div style={{ ...CARD, marginBottom: 30 }}>
        <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 18, margin: '0 0 20px' }}>{t('achievements.title')}</h2>
        <AchievementsGrid works={works} watched={watched} ratings={ratings} />
      </div>

      {/* Category + Status */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 26, marginBottom: 30 }}>
        <div style={CARD}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 18, margin: '0 0 18px' }}>{t('stats.byCategory')}</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {Object.keys(catCount).filter((k) => catCount[k]).map((k) => (
              <div key={k}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                  <span>{t('cat.' + k)}</span><span style={{ color: 'var(--color-muted)' }}>{catCount[k]}</span>
                </div>
                <div style={{ height: 10, borderRadius: 10, width: `${Math.round(catCount[k] / catMax * 100)}%`, background: CAT_COLORS[k] || 'var(--color-accent)', minWidth: 10 }} />
              </div>
            ))}
          </div>
        </div>
        <div style={CARD}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 18, margin: '0 0 18px' }}>{t('stats.byStatus')}</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {['termine', 'en_cours', 'a_voir', 'abandonne'].map((k) => (
              <div key={k}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 6 }}>
                  <span style={{ width: 11, height: 11, borderRadius: '50%', background: STATUS[k].color, flexShrink: 0, display: 'inline-block' }} />
                  <span>{t('status.' + k)}</span>
                  <span style={{ color: 'var(--color-muted)', marginLeft: 'auto' }}>{statusCount[k] || 0}</span>
                </div>
                <div style={{ height: 8, borderRadius: 8, width: `${Math.round((statusCount[k] || 0) / Math.max(1, statusTotal) * 100)}%`, background: STATUS[k].color, minWidth: 6 }} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Ratings Dist + Decade */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 26, marginBottom: 30 }}>
        <div style={CARD}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 18, margin: '0 0 18px' }}>{t('stats.ratingsDist')}</h2>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 110 }}>
            {ratingDist.map((n, i) => (
              <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, height: '100%', justifyContent: 'flex-end' }}>
                <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{n || ''}</span>
                <div style={{ width: '100%', borderRadius: '8px 8px 0 0', height: `${Math.round(n / rdMax * 70)}%`, background: 'var(--color-gold)', minHeight: n ? 4 : 0 }} />
                <span style={{ fontSize: 12, color: 'var(--color-gold)', letterSpacing: -1 }}>{'★'.repeat(i + 1)}</span>
              </div>
            ))}
          </div>
        </div>
        <div style={CARD}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 18, margin: '0 0 18px' }}>{t('stats.byDecade')}</h2>
          {sortedDecades.length === 0
            ? <div style={{ fontSize: 13, color: 'var(--color-muted-2)' }}>—</div>
            : (
              <div style={{ overflowX: 'auto', paddingBottom: 4 }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 110, minWidth: sortedDecades.length * 44 }}>
                {sortedDecades.map((decade) => (
                  <div key={decade} style={{ flex: 1, minWidth: 38, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, height: '100%', justifyContent: 'flex-end' }}>
                    <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{decadeCount[decade]}</span>
                    <div style={{ width: '100%', borderRadius: '8px 8px 0 0', height: `${Math.round(decadeCount[decade] / decMax * 70)}%`, background: 'linear-gradient(180deg, var(--color-blue), color-mix(in srgb, var(--color-blue) 50%, var(--color-bg)))', minHeight: 4 }} />
                    <span style={{ fontSize: 12, color: 'var(--color-muted-2)', whiteSpace: 'nowrap' }}>{decade}s</span>
                  </div>
                ))}
              </div>
              </div>
            )}
        </div>
      </div>

      {/* Top Genres + Top Rated */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 26 }}>
        <div style={CARD}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 18, margin: '0 0 18px' }}>{t('stats.topGenres')}</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {topGenres.map(([g, n]) => (
              <div key={g}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}><span>{g}</span><span style={{ color: 'var(--color-muted)' }}>{n}</span></div>
                <div style={{ height: 8, borderRadius: 8, width: `${Math.round(n / gMax * 100)}%`, background: 'var(--color-accent-fill)', minWidth: 8 }} />
              </div>
            ))}
          </div>
        </div>
        <div style={CARD}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 18, margin: '0 0 18px' }}>{t('stats.topRated')}</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {topRated.length === 0 && <div style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('stats.topRatedEmpty')}</div>}
            {topRated.map((w) => (
              <div key={w.id} {...pressable(() => onOpenWork(w.id), { role: 'link' })} style={{ display: 'flex', alignItems: 'center', gap: 13, cursor: 'pointer' }}>
                <PosterBox id={w.id} title={w.title} poster={w.poster} width={44} height={62} radius={10} fontSize={15} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{w.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--color-muted-2)' }}>{t('cat.' + w.category)} · {w.year}</div>
                </div>
                <span style={{ fontSize: 13, color: 'var(--color-gold)', fontWeight: 600, flexShrink: 0 }}>★ {ratings[`w:${w.id}`]}/5</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
