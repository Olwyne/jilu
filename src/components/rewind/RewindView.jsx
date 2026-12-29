import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { localizedPoster, localizedTitle } from '../../lib/domain'
import { buildRewind, defaultYear, rewindYears } from '../../lib/rewind'
import PosterBox from '../ui/PosterBox'
import Button from '../ui/Button'
import Card from '../ui/Card'
import Select from '../ui/Select'
import { drawRewind, figures, monthName, shareImage } from './rewindImage'
import styles from './Rewind.module.css'

const UNIT = { mangas: 'chapters', musique: 'tracks' }

function WorkList({ title, items, works, language }) {
  if (!items.length) return null
  return (
    <Card pad="md">
      <h2 className={styles.heading}>{title}</h2>
      <ol className={styles.works}>
        {items.map(({ id, detail }) => {
          const name = localizedTitle(works[id], language)
          return (
            <li key={id}>
              <Link to={`/work/${id}`} className={styles.work}>
                <PosterBox id={id} title={name} poster={localizedPoster(works[id], language)} width={40} height={58} radius={8} />
                <span className={styles.workText}>
                  <span className={styles.workTitle}>{name}</span>
                  <span className={styles.muted}>{detail}</span>
                </span>
              </Link>
            </li>
          )
        })}
      </ol>
    </Card>
  )
}

// loadCatalog : charge les épisodes de toute la bibliothèque. Avant la fin, les chiffres seraient partiels : rien n'est affiché.
export default function RewindView({ works, watched, rewatch, ratings, synced, loadCatalog }) {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const [status, setStatus] = useState('loading')
  const [attempt, setAttempt] = useState(0)
  const [chosenYear, setChosenYear] = useState(null)
  const [sharing, setSharing] = useState(false)
  const [shareFailed, setShareFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    loadCatalog().then(
      () => { if (!cancelled) setStatus('ready') },
      (e) => { console.warn('[rewind]', e); if (!cancelled) setStatus('error') },
    )
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadCatalog est recréée à chaque rendu
  }, [attempt, synced])

  const years = useMemo(() => rewindYears({ works, watched, rewatch }), [works, watched, rewatch])
  const year = years.includes(chosenYear) ? chosenYear : defaultYear(years)
  const rewind = useMemo(() => buildRewind({ works, watched, rewatch, ratings }, year), [works, watched, rewatch, ratings, year])

  if (status === 'loading') return <div role="status" aria-busy="true" className="jilu-fallback">{t('rewind.loading')}</div>
  if (status === 'error') return (
    <div role="alert" className={styles.message}>
      <p>{t('rewind.loadError')}</p>
      <Button onClick={() => { setStatus('loading'); setAttempt((n) => n + 1) }}>{t('rewind.retry')}</Button>
    </div>
  )
  if (!years.length) return <p className={styles.message}>{t('rewind.empty')}</p>

  const [hero, ...rest] = figures(rewind, t)
  const peak = Math.max(...rewind.months)

  async function handleShare() {
    setSharing(true)
    setShareFailed(false)
    try {
      await shareImage(await drawRewind(rewind, { t, language, titleOf: (id) => localizedTitle(works[id], language) }), `jilu-rewind-${year}.png`)
    } catch (e) {
      console.warn('[rewind]', e)
      setShareFailed(true)
    }
    setSharing(false)
  }

  return (
    <div className={styles.page}>
      <div className={styles.toolbar}>
        <Select value={year} options={years.map((y) => ({ value: y, label: String(y) }))} onChange={(y) => { setChosenYear(y); setShareFailed(false) }} label={t('rewind.year')} />
        {!rewind.empty && <Button variant="primary" onClick={handleShare} busy={sharing} disabled={sharing}>{t('rewind.share')}</Button>}
      </div>
      {shareFailed && <p role="alert" className={styles.error}>{t('rewind.shareError')}</p>}
      {rewind.skipped > 0 && <p className={styles.muted}>{t('rewind.skipped', { count: rewind.skipped })}</p>}

      {rewind.empty ? <p className={styles.message}>{t('rewind.emptyYear', { year })}</p> : (
        <>
          <Card pad="md" className={styles.hero}>
            <div>
              <div className={styles.heroValue}>{hero[0]}</div>
              <div className={styles.muted}>{hero[1]}</div>
            </div>
            <dl className={styles.figures}>
              {rest.map(([value, label]) => (
                <div key={label} className={styles.figure}>
                  <dt className={styles.muted}>{label}</dt>
                  <dd className={styles.value}>{value}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <Card pad="md">
            <h2 className={styles.heading}>{t('rewind.byMonth')}</h2>
            <p className={styles.muted}>{t('rewind.recordMonth', { month: monthName(rewind.recordMonth, language) })}</p>
            <ol className={styles.months}>
              {rewind.months.map((n, m) => (
                <li key={m} className={styles.month}>
                  <span className="sr-only">{monthName(m, language)}, {n}</span>
                  <span aria-hidden="true" className={styles.track}><span className={m === rewind.recordMonth ? styles.barPeak : styles.bar} style={{ height: `${(n / peak) * 100}%` }} /></span>
                  <span aria-hidden="true" className={styles.monthLabel}>{monthName(m, language)[0].toUpperCase()}</span>
                </li>
              ))}
            </ol>
          </Card>

          <div className={styles.columns}>
            <WorkList title={t('rewind.topWorks')} works={works} language={language}
              items={rewind.topWorks.map(({ id, count }) => ({ id, detail: `${count} ${t(`rewind.${UNIT[works[id].category] || 'episodes'}`, { count })}` }))} />
            <WorkList title={t('rewind.topRated')} works={works} language={language}
              items={rewind.topRated.map(({ id, rating }) => ({ id, detail: t('rewind.rating', { rating }) }))} />
          </div>

          {rewind.topGenres.length > 0 && (
            <Card pad="md">
              <h2 className={styles.heading}>{t('rewind.topGenres')}</h2>
              <p className={styles.genres}>{rewind.topGenres.join(', ')}</p>
            </Card>
          )}
          <p className={styles.muted}>{t('rewind.note')}</p>
        </>
      )}
    </div>
  )
}
