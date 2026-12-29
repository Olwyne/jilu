import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '../../i18n/index.js'
import { pressable } from '../../lib/a11y'
import { seasonLabel } from '../../lib/domain'
import Card from '../ui/Card'
import ListenLinks from './ListenLinks'
import RewatchControl, { TimesBadge } from './Rewatch'

function fmtFull(ts) {
  return new Date(ts).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', year: 'numeric' })
}


function epLabel(work, season, ep, t) {
  const cat = work.category
  const epWord = t('term.' + cat + '.ep')
  const seasonCat = ['series', 'animes', 'musique'].includes(cat)
  const base = seasonCat ? `${seasonLabel(work, season)} · ${epWord} ${ep.n}` : `${epWord} ${ep.n}`
  return ep.title && !/^Épisode /.test(ep.title) ? `${base} · ${ep.title}` : base
}

export default function SeasonList({ work, watched, rewatch, onToggleEpisode, onMarkSeason, onOpenEpisode, onAddRewatch, onUndoRewatch }) {
  const { t } = useTranslation()
  const now = Date.now()
  const firstUnwatched = work.seasons.find((s) => s.episodes.some((e) => e.air > 0 && e.air <= now && !watched[`${work.id}-${s.n}-${e.n}`]))
  const lastSeason = work.seasons[work.seasons.length - 1]
  const [expanded, setExpanded] = useState(() => new Set(lastSeason ? [firstUnwatched ? firstUnwatched.n : lastSeason.n] : []))

  function toggleExpanded(n) {
    const next = new Set(expanded)
    if (next.has(n)) next.delete(n); else next.add(n)
    setExpanded(next)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {work.seasons.map((s) => {
        const aired = s.episodes.filter((e) => e.air > 0 && e.air <= now)
        const done = aired.filter((e) => watched[`${work.id}-${s.n}-${e.n}`]).length
        const allDone = aired.length > 0 && done === aired.length
        const airedKeys = aired.map((e) => `${s.n}-${e.n}`)
        const isOpen = expanded.has(s.n)
        return (
          <Card key={s.n} dense strong clip>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 20px' }}>
              <div {...pressable(() => toggleExpanded(s.n), { expanded: isOpen })} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', cursor: 'pointer' }}>
                <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 17 }}>{s.name || t('season.default', { n: s.n })}</span>
                {s.release && <span style={{ fontSize: 12, color: 'var(--color-muted-2)' }}>{fmtFull(s.release)}</span>}
                <span style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('season.seen', { done, total: s.episodes.length })}</span>
                {allDone && <TimesBadge rewatch={rewatch} keys={airedKeys} />}
              </div>
              <div
                {...pressable(() => { if (allDone && !window.confirm(t('season.confirmUnmark'))) return; onMarkSeason(work.id, s.n) })}
                style={{ flexShrink: 0, fontSize: 12.5, color: 'var(--color-accent)', fontWeight: 600, padding: '5px 10px', borderRadius: 8, cursor: 'pointer' }}
              >
                {allDone ? t('season.unmarkAll') : t('season.markAll')}
              </div>
            </div>
            {isOpen && (
              <div>
                {work.category === 'musique' && <div style={{ padding: '0 20px 12px' }}><ListenLinks work={work} album={s} /></div>}
                {allDone && onAddRewatch && (
                  <div style={{ padding: '0 20px 14px' }}>
                    <RewatchControl category={work.category} keys={airedKeys} rewatch={rewatch} firstDate={watched[`${work.id}-${airedKeys[0]}`]}
                      onAdd={() => onAddRewatch(work.id, airedKeys)} onUndo={() => onUndoRewatch(work.id, airedKeys)} />
                  </div>
                )}
                {s.episodes.map((e) => {
                  const key = `${work.id}-${s.n}-${e.n}`
                  const isWatched = !!watched[key]
                  const aired2 = e.air > 0 && e.air <= now
                  return (
                    <div key={e.n} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 20px', borderTop: '1px solid var(--color-border)' }}>
                      <div
                        {...pressable(() => { if (aired2) onToggleEpisode(work.id, s.n, e.n) }, { role: 'checkbox', checked: isWatched, label: epLabel(work, s, e, t), disabled: !aired2 })}
                        style={{ width: 26, height: 26, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, cursor: aired2 ? 'pointer' : 'not-allowed', color: 'var(--color-on-accent)', background: isWatched ? 'var(--color-accent-fill)' : 'transparent', border: `2px solid ${isWatched ? 'var(--color-accent-fill)' : (aired2 ? 'var(--color-check-border)' : 'var(--color-check-border-dim)')}` }}
                      >
                        {isWatched ? '✓' : ''}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ fontWeight: 600, fontSize: 14.5, textDecoration: isWatched ? 'line-through' : 'none', color: isWatched ? 'var(--color-muted)' : (aired2 ? 'inherit' : 'var(--color-muted)') }}>{epLabel(work, s, e, t)}</span>
                        {e.air > 1000 && <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--color-muted)', fontWeight: 500 }}>{fmtFull(e.air)}</span>}
                      </div>
                      {isWatched && <TimesBadge rewatch={rewatch} keys={[`${s.n}-${e.n}`]} />}
                      {aired2
                        ? <div {...pressable(() => onOpenEpisode(work, s, e), { label: epLabel(work, s, e, t) })} style={{ width: 28, height: 28, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: aired2 ? 'var(--color-muted)' : 'transparent', fontSize: 20, lineHeight: 1 }}>›</div>
                        : <div aria-hidden="true" style={{ width: 28, height: 28, flexShrink: 0 }} />}
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        )
      })}
    </div>
  )
}
