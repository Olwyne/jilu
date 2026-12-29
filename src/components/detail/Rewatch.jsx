import { useTranslation } from 'react-i18next'
import { timesSeen } from '../../lib/rewatch'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import styles from './Rewatch.module.css'

const VERB = { mangas: 'read', livres: 'read', jeux: 'play', musique: 'listen' }

export function TimesBadge({ rewatch, keys }) {
  const { t } = useTranslation()
  const count = timesSeen(rewatch, keys)
  if (count < 2) return null
  return <Badge tone="neutral"><span aria-hidden="true">×{count}</span><span className="sr-only">{t('rewatch.times', { count })}</span></Badge>
}

// keys : les épisodes concernés, ou ['w'] pour une œuvre sans épisodes. Les dates ne sont listées que pour une seule clé.
export default function RewatchControl({ category, keys, rewatch, firstDate, onAdd, onUndo }) {
  const { t, i18n } = useTranslation()
  const format = (ts) => new Date(ts).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })
  const dates = keys.length === 1 ? rewatch?.[keys[0]] || [] : []
  const canUndo = keys.some((k) => rewatch?.[k]?.length)
  return (
    <div className={styles.control}>
      {keys.length === 1 && (typeof firstDate === 'number' || dates.length > 0) && (
        <div className={styles.dates}>
          {typeof firstDate === 'number' && <div>{t('rewatch.first', { date: format(firstDate) })}</div>}
          {dates.length > 0 && <div>{t('rewatch.again', { dates: dates.map(format).join(', ') })}</div>}
        </div>
      )}
      <div className={styles.buttons}>
        <Button size="sm" onClick={onAdd}>{t(`rewatch.add.${VERB[category] || 'watch'}`)}</Button>
        {canUndo && <Button size="sm" variant="ghost" onClick={onUndo}>{t('rewatch.undo')}</Button>}
      </div>
    </div>
  )
}
