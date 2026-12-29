import { lazy, Suspense, useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '../../i18n/index.js'
import { localizedTitle, seasonLabel } from '../../lib/domain'
import { tmdbFetchEpisode } from '../../catalog/tmdb'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import IconButton from '../ui/IconButton'
import StarRating from '../ui/StarRating'
import ListenLinks from '../detail/ListenLinks'
import RewatchControl from '../detail/Rewatch'

function fmtDate(ts) {
  if (!ts || ts === Infinity) return null
  return new Date(ts).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', year: 'numeric' })
}


// L'éditeur de texte (Tiptap) pèse plus que le reste de la page : chargé après
const ReviewFeed = lazy(() => import('../detail/ReviewFeed'))

export default function EpisodeModal({ work, sNum, eNum, ratings, actions, watched, rewatch, currentUser, onClose }) {
  const { t, i18n } = useTranslation()
  const season = work.seasons.find((s) => s.n === sNum)
  const ep = season.episodes.find((e) => e.n === eNum)
  const key = `${work.id}-${sNum}-${eNum}`
  const myRating = ratings[`e:${key}`] || 0
  const isWatched = !!(watched && watched[key])
  const epWord = t('term.' + work.category + '.ep')
  const label = `${seasonLabel(work, season)} · ${epWord} ${eNum}${ep.title && !/^Épisode /.test(ep.title) ? ' · ' + ep.title : ''}`

  const [overview, setOverview] = useState(null)
  const [revealed, setRevealed] = useState(false)

  useEffect(() => {
    if (!work.sourceId || work.source !== 'tmdb' || work.category === 'films') return
    tmdbFetchEpisode(work.sourceId, sNum, eNum, i18n.language?.startsWith('fr') ? 'fr-FR' : 'en-US')
      .then((d) => { if (d.overview) setOverview(d.overview) })
      .catch(() => {})
  }, [work.sourceId, work.source, work.category, sNum, eNum, i18n.language])

  const spoilerVisible = isWatched || revealed

  function handleStarClick(n) {
    actions.setRating('e', key, n)
  }

  return (
    <Modal onClose={onClose} label={label} backdropStyle={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.68)', zIndex: 70, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '5vh 20px 20px', overflowY: 'auto' }} panelStyle={{ width: '100%', maxWidth: 680, background: 'var(--color-modal-bg)', border: '1px solid var(--color-border-btn)', borderRadius: 22, overflow: 'hidden' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 15, padding: '20px 26px', borderBottom: '1px solid var(--color-border)' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12.5, color: 'var(--color-muted-2)' }}>{localizedTitle(work, i18n.language)}</div>
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 19, marginTop: 2 }}>{label}</div>
            {ep.air && ep.air !== Infinity && (
              <div style={{ fontSize: 12.5, color: 'var(--color-muted)', marginTop: 5 }}>{fmtDate(ep.air)}</div>
            )}
          </div>
          <IconButton size="sm" label={t('common.close')} onClick={onClose} style={{ fontSize: 18 }}>✕</IconButton>
        </div>

        {work.category === 'musique' && (
          <div style={{ padding: '14px 26px', borderBottom: '1px solid var(--color-border)' }}>
            <ListenLinks work={work} track={ep.title} />
          </div>
        )}

        {/* Overview */}
        {overview && (
          <div style={{ padding: '14px 26px', borderBottom: '1px solid var(--color-border)', fontSize: 14, lineHeight: 1.6, color: 'var(--color-muted)' }}>
            {overview}
          </div>
        )}

        {/* Ma note */}
        <div style={{ padding: '16px 26px', display: 'flex', alignItems: 'center', gap: 12, borderBottom: '1px solid var(--color-border)' }}>
          <span style={{ fontSize: 13, color: 'var(--color-muted-2)', fontWeight: 600 }}>{t('detail.myRating')}</span>
          <StarRating value={myRating} onChange={handleStarClick} label={t('detail.myRating')} size="lg" />
        </div>

        {isWatched && actions.addRewatch && (
          <div style={{ padding: '14px 26px', borderBottom: '1px solid var(--color-border)' }}>
            <RewatchControl category={work.category} keys={[`${sNum}-${eNum}`]} rewatch={rewatch} firstDate={watched[key]}
              onAdd={() => actions.addRewatch(work.id, [`${sNum}-${eNum}`])} onUndo={() => actions.undoRewatch(work.id, [`${sNum}-${eNum}`])} />
          </div>
        )}

        {/* Avis + feed — avec spoiler gate */}
        <div style={{ position: 'relative' }}>
          <div
            style={{ padding: '16px 26px 26px', filter: spoilerVisible ? 'none' : 'blur(7px)', pointerEvents: spoilerVisible ? 'auto' : 'none', userSelect: spoilerVisible ? 'auto' : 'none', transition: 'filter var(--motion-slow)' }}
          >
            <Suspense fallback={null}>
              <ReviewFeed
                workId={work.id}
                sNum={sNum}
                eNum={eNum}
                currentUser={currentUser}
                myRating={myRating}
              />
            </Suspense>
          </div>

          {!spoilerVisible && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 20 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--color-text)', textAlign: 'center' }}>{t('episode.notSeen')}</div>
              <Button variant="primary" size="sm" onClick={() => setRevealed(true)}>
                {t('episode.reveal')}
              </Button>
            </div>
          )}
        </div>
      
    </Modal>
  )
}
