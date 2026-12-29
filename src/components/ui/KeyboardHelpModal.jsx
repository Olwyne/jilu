import { useTranslation } from 'react-i18next'
import Button from './Button'
import Modal from './Modal'

const SHORTCUTS = [
  { keys: ['g', 'h'], action: 'route.home.title' },
  { keys: ['g', 'l'], action: 'route.library.title' },
  { keys: ['g', 'c'], action: 'route.calendar.title' },
  { keys: ['g', 's'], action: 'route.stats.title' },
  { keys: ['g', 'p'], action: 'route.profile.title' },
  { keys: ['g', 'a'], action: 'route.account.title' },
  { keys: ['Esc'], action: 'shortcuts.back' },
  { keys: ['?'], action: 'shortcuts.help' },
]

export default function KeyboardHelpModal({ onClose }) {
  const { t } = useTranslation()
  const titleId = 'keyboard-help-title'

  return (
    <Modal
      onClose={onClose}
      labelledBy={titleId}
      backdropStyle={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      panelStyle={{ background: 'var(--color-modal-bg)', border: '1px solid var(--color-border-btn)', borderRadius: 20, padding: '28px 32px', width: 340, maxWidth: '90vw' }}
    >
      <h2 id={titleId} style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 18, marginBottom: 20, margin: '0 0 20px' }}>
        {t('shortcuts.title')}
      </h2>
      <dl style={{ display: 'flex', flexDirection: 'column', gap: 10, margin: 0 }}>
        {SHORTCUTS.map(({ keys, action }) => (
          <div key={keys.join('+')} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <dt style={{ fontSize: 14, color: 'var(--color-muted)', fontWeight: 'normal' }}>{t(action)}</dt>
            <dd style={{ margin: 0, display: 'flex', gap: 4 }}>
              {keys.map((k) => (
                <kbd key={k} style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 700, padding: '3px 8px', borderRadius: 7, background: 'var(--color-chip-bg)', border: '1px solid var(--color-border-btn)', color: 'var(--color-muted-2)' }}>
                  {k}
                </kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <Button variant="secondary" block style={{ marginTop: 22 }} onClick={onClose} aria-label={t('shortcuts.close')}>
        {t('shortcuts.close')}
      </Button>
    </Modal>
  )
}
