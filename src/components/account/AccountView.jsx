import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Modal from '../ui/Modal'
import emailjs from '@emailjs/browser'
import { doc, getDoc, setDoc, getDocs, writeBatch, collection, query, where, documentId } from 'firebase/firestore'
import { getTodayKey } from '../../lib/quizQuestions'
import { db } from '../../firebase'
import { useAuth } from '../../contexts/AuthContext'
import { initials } from '../../lib/domain'
import EditProfileModal from '../modals/EditProfileModal'
import Button from '../ui/Button'
import Chip from '../ui/Chip'
import Badge from '../ui/Badge'
import Card from '../ui/Card'

const TYPE_EMOJI = { bug: '🐛', suggestion: '💡', other: '💬' }

// Libellé visible des champs du formulaire : un placeholder disparaît dès qu'on tape
const FIELD_LABEL = { fontSize: 13, fontWeight: 600, color: 'var(--color-muted)', marginBottom: -6 }

const RATE_LIMIT = 3
const WINDOW_MS = 24 * 60 * 60 * 1000

function FeedbackSection({ profile }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [type, setType] = useState('suggestion')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [status, setStatus] = useState('idle')

  const FEEDBACK_TYPES = [
    { value: 'bug', label: t('feedback.bug') },
    { value: 'suggestion', label: t('feedback.suggestion') },
    { value: 'other', label: t('feedback.other') },
  ]

  async function handleSend() {
    if (!subject.trim() || !message.trim() || !user) return
    setStatus('loading')
    try {
      const userRef = doc(db, 'users', user.uid)
      const snap = await getDoc(userRef)
      const now = Date.now()
      const prev = (snap.data()?.feedbackTimestamps ?? []).filter(t => now - t < WINDOW_MS)
      if (prev.length >= RATE_LIMIT) {
        setStatus('ratelimit')
        setTimeout(() => setStatus('idle'), 4000)
        return
      }
      await emailjs.send(
        import.meta.env.VITE_EMAILJS_SERVICE_ID,
        import.meta.env.VITE_EMAILJS_TEMPLATE_ID,
        {
          type: FEEDBACK_TYPES.find(ft => ft.value === type)?.label ?? type,
          emoji: TYPE_EMOJI[type],
          subject: subject.trim(),
          message: message.trim(),
          user_handle: profile?.handle || '—',
          user_uid: user.uid,
          user_agent: navigator.userAgent,
          language: navigator.language,
          screen: `${screen.width}×${screen.height} (viewport ${window.innerWidth}×${window.innerHeight})`,
          sent_at: new Date().toLocaleString('fr-FR'),
        },
        import.meta.env.VITE_EMAILJS_PUBLIC_KEY,
      )
      await setDoc(userRef, { feedbackTimestamps: [...prev, now] }, { merge: true })
      setStatus('success')
      setSubject('')
      setMessage('')
      setType('suggestion')
      setTimeout(() => setStatus('idle'), 4000)
    } catch {
      setStatus('error')
      setTimeout(() => setStatus('idle'), 4000)
    }
  }

  return (
    <Card clip style={{ marginBottom: 24, padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {FEEDBACK_TYPES.map(ft => (
          <Chip key={ft.value} active={type === ft.value} onClick={() => setType(ft.value)}>{ft.label}</Chip>
        ))}
      </div>
      <label htmlFor="feedback-subject" style={FIELD_LABEL}>{t('feedback.subjectLabel')}</label>
      <input
        id="feedback-subject"
        value={subject}
        onChange={e => setSubject(e.target.value)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--color-border-btn)', background: 'var(--color-surface-row)', color: 'var(--color-text)', fontSize: 14, outline: 'none', boxSizing: 'border-box' }}
      />
      <label htmlFor="feedback-message" style={FIELD_LABEL}>{t('feedback.messageLabel')}</label>
      <textarea
        id="feedback-message"
        value={message}
        onChange={e => setMessage(e.target.value)}
        placeholder={t('feedback.messagePlaceholder')}
                rows={4}
        style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--color-border-btn)', background: 'var(--color-surface-row)', color: 'var(--color-text)', fontSize: 14, outline: 'none', resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box' }}
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Button variant="primary" onClick={handleSend} disabled={status === 'loading' || !subject.trim() || !message.trim()}>
          {status === 'loading' ? t('feedback.sending') : t('feedback.send')}
        </Button>
        {status === 'success' && <span style={{ fontSize: 13, color: 'var(--color-green)', fontWeight: 600 }}>{t('feedback.success')}</span>}
        {status === 'error' && <span style={{ fontSize: 13, color: 'var(--color-danger-text)', fontWeight: 600 }}>{t('feedback.error')}</span>}
        {status === 'ratelimit' && <span style={{ fontSize: 13, color: 'var(--color-danger-text)', fontWeight: 600 }}>{t('feedback.rateLimit')}</span>}
      </div>
    </Card>
  )
}

function Toggle({ on, onToggle, label, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onToggle} style={{ width: 44, height: 26, borderRadius: 26, flexShrink: 0, cursor: 'pointer', position: 'relative', border: 'none', padding: 0, boxShadow: on ? 'none' : 'inset 0 0 0 1px var(--color-control-edge)', background: on ? 'var(--color-accent)' : 'rgba(128,128,160,.25)', transition: 'background var(--motion-moderate)' }}>
      <div style={{ position: 'absolute', top: 3, left: 3, transform: on ? 'translateX(18px)' : 'none', width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'transform var(--motion-moderate)' }} />
    </button>
  )
}

function Section({ rows, settings, onToggleSetting }) {
  const { t } = useTranslation()
  const live = rows.filter((r) => !r[3])
  const soon = rows.filter((r) => r[3])
  return (
    <Card clip style={{ marginBottom: 24 }}>
      {live.map(([key, label, desc]) => (
        <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '16px 20px', borderTop: '1px solid var(--color-border-sm)' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 14.5 }}>{label}</div>
            <div style={{ fontSize: 12.5, color: 'var(--color-muted)', marginTop: 2 }}>{desc}</div>
          </div>
          <Toggle on={!!settings[key]} onToggle={() => onToggleSetting(key)} label={label} />
        </div>
      ))}
      {soon.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '14px 20px', borderTop: '1px solid var(--color-border-sm)', fontSize: 13, color: 'var(--color-muted)' }}>
          <Badge tone="neutral">{t('settings.comingSoon')}</Badge>
          {soon.map((r) => r[1]).join(' · ')}
        </div>
      )}
    </Card>
  )
}

export default function AccountView({ profile, settings, onToggleSetting, onSaveProfile, onMarkAll, onReset, onLogout, onSync, onClearAll, onImportTVTime, onImportTVTimeOut, onRefreshAll, onChangeLanguage, onExportJSON, onExportCSV }) {
  const { t, i18n: i18nInstance } = useTranslation()
  const { user, deleteAccount } = useAuth()
  const [syncLabel, setSyncLabel] = useState(null)
  const [refreshLabel, setRefreshLabel] = useState(null)
  const [importLabel, setImportLabel] = useState(null)
  const [importOutLabel, setImportOutLabel] = useState(null)
  const [failedItems, setFailedItems] = useState([])
  const [failedOutItems, setFailedOutItems] = useState([])
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteStatus, setDeleteStatus] = useState('idle')
  const [deletePassword, setDeletePassword] = useState('')

  const PREF_ROWS = [
    ['notifNewEp', t('settings.notifNewEp'), t('settings.notifNewEpDesc'), true],
    ['notifCalendar', t('settings.notifCalendar'), t('settings.notifCalendarDesc'), true],
    ['notifWeekly', t('settings.notifWeekly'), t('settings.notifWeeklyDesc'), true],
  ]
  const PLAYBACK_ROWS = [
    ['autoNext', t('settings.autoNext'), t('settings.autoNextDesc'), true],
    ['spoilerFree', t('settings.spoilerFree'), t('settings.spoilerFreeDesc'), true],
    ['adult', t('settings.adult'), t('settings.adultDesc'), true],
  ]
  const PRIVACY_ROWS = [
    ['publicProfile', t('settings.publicProfile'), t('settings.publicProfileDesc')],
  ]

  async function handleRefreshAll() {
    await onRefreshAll((msg) => setRefreshLabel(msg))
    setTimeout(() => setRefreshLabel(null), 4000)
  }

  async function handleSync() {
    setSyncLabel(t('settings.syncing'))
    try { await onSync(); setSyncLabel(t('settings.synced')) } catch { setSyncLabel(t('settings.syncError')) }
    setTimeout(() => setSyncLabel(null), 3000)
  }

  async function handleImport() {
    setFailedItems([])
    await onImportTVTime(msg => setImportLabel(msg), list => setFailedItems(list))
    setTimeout(() => setImportLabel(null), 6000)
  }

  async function handleImportOut() {
    setFailedOutItems([])
    await onImportTVTimeOut(msg => setImportOutLabel(msg), list => setFailedOutItems(list))
    setTimeout(() => setImportOutLabel(null), 6000)
  }

  async function handleDeleteAccount() {
    if (!user) return
    setDeleteStatus('loading')
    try {
      const uid = user.uid
      await deleteAccount(deletePassword, async () => {
        const deleteAll = async (docs) => {
          for (let i = 0; i < docs.length; i += 499) {
            const batch = writeBatch(db)
            docs.slice(i, i + 499).forEach((d) => batch.delete(d.ref))
            await batch.commit()
          }
        }
        for (const name of ['works', 'watched', 'library', 'migrations']) {
          await deleteAll((await getDocs(collection(db, 'users', uid, name))).docs)
        }
        await deleteAll((await getDocs(query(collection(db, 'reviews'), where('userId', '==', uid)))).docs)
        // Fiches locales du catalogue (œuvres importées sans correspondance) : publiques, et l'uid est dans leur id
        await deleteAll((await getDocs(query(collection(db, 'catalog'), where(documentId(), '>=', `local-${uid}-`), where(documentId(), '<', `local-${uid}-`)))).docs)
        // Scores du quiz : un document par jour joué, sous quiz/{jour}. Sans liste des jours joués, on efface
        // chaque jour depuis la création du compte (± 1 jour : fuseaux horaires) ; effacer un score absent est sans effet.
        const quizScores = []
        const day = new Date(user.metadata?.creationTime || Date.now())
        day.setDate(day.getDate() - 1)
        const lastDay = Date.now() + 24 * 60 * 60 * 1000
        for (; day.getTime() <= lastDay; day.setDate(day.getDate() + 1)) {
          quizScores.push({ ref: doc(db, 'quiz', getTodayKey(day), 'scores', uid) })
        }
        await deleteAll(quizScores)
        const handle = (profile?.handle || '').toLowerCase()
        const last = writeBatch(db)
        if (handle) last.delete(doc(db, 'pseudos', handle))
        last.delete(doc(db, 'follows', uid))
        last.delete(doc(db, 'quotas', uid))
        last.delete(doc(db, 'users', uid))
        await last.commit()
      })
    } catch (e) {
      const wrongPw = e?.code === 'auth/wrong-password' || e?.code === 'auth/invalid-credential'
      setDeleteStatus(wrongPw ? 'wrongPassword' : 'error')
      setTimeout(() => setDeleteStatus('idle'), 6000)
    }
  }

  const isDark = settings.darkMode !== false

  return (
    <div>
      {editOpen && (
        <EditProfileModal
          profile={profile}
          onSave={onSaveProfile}
          onClose={() => setEditOpen(false)}
        />
      )}
      {deleteOpen && (
        <Modal onClose={() => { setDeleteOpen(false); setDeletePassword('') }} dismissable={deleteStatus !== 'loading'} label={t('settings.deleteAccountTitle')} backdropStyle={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.65)', backdropFilter: 'blur(4px)', zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }} panelStyle={{ width: '100%', maxWidth: 400, background: 'var(--color-modal-bg)', border: '1px solid var(--color-border-btn)', borderRadius: 22, padding: 28, boxShadow: '0 30px 80px rgba(0,0,0,.6)' }}>
            <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 22, margin: '0 0 12px' }}>{t('settings.deleteAccountTitle')}</h2>
            <div style={{ fontSize: 14, color: 'var(--color-muted)', lineHeight: 1.6, marginBottom: 20 }}>{t('settings.deleteAccountDesc')}</div>
            <input
              type="password"
              placeholder={t('settings.deleteAccountPassword')}
              autoComplete="current-password"
              aria-invalid={deleteStatus === 'wrongPassword' || undefined}
              aria-label={t('settings.deleteAccountPassword')}
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              disabled={deleteStatus === 'loading'}
              style={{ width: '100%', padding: '11px 14px', borderRadius: 12, border: '1px solid var(--color-border-btn)', background: 'var(--color-input-bg, var(--color-surface))', color: 'var(--color-text)', fontSize: 14, marginBottom: 16, boxSizing: 'border-box', outline: 'none' }}
            />
            {(deleteStatus === 'error' || deleteStatus === 'wrongPassword') && (
              <div role="alert" style={{ fontSize: 13, color: 'var(--color-danger-text)', marginBottom: 16, fontWeight: 600 }}>
                {deleteStatus === 'wrongPassword' ? t('settings.deleteAccountWrongPassword') : t('settings.deleteAccountError')}
              </div>
            )}
            <div style={{ display: 'flex', gap: 10 }}>
              <Button variant="secondary" style={{ flex: 1 }} onClick={() => { setDeleteOpen(false); setDeletePassword('') }} disabled={deleteStatus === 'loading'}>
                {t('settings.deleteAccountCancel')}
              </Button>
              <Button variant="danger" style={{ flex: 1 }} onClick={handleDeleteAccount} disabled={deleteStatus === 'loading' || !deletePassword}>
                {deleteStatus === 'loading' ? t('settings.deleteAccountDeleting') : t('settings.deleteAccountConfirm')}
              </Button>
            </div>
          
        </Modal>
      )}
      <Card style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap', padding: 24, marginBottom: 26 }}>
        <div style={{ width: 76, height: 76, flexShrink: 0, borderRadius: '50%', background: 'var(--gradient-brand)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 30, color: '#fff' }}>
          {initials(profile.handle || profile.name)}
        </div>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 26, margin: 0 }}>{profile.handle || '—'}</div>
            <button type="button" onClick={() => setEditOpen(true)} style={{ fontSize: 12.5, color: 'var(--color-accent)', cursor: 'pointer', fontWeight: 600, background: 'none', border: 'none', padding: 0, fontFamily: 'inherit' }}>{t('settings.modify')}</button>
          </div>
          <div style={{ color: 'var(--color-muted)', fontSize: 14, marginTop: 3 }}>{user?.email || profile.email}</div>
          <div style={{ color: 'var(--color-muted-3)', fontSize: 12.5, marginTop: 8 }}>{t('settings.memberSince') + ' '}{profile.memberSince}</div>
        </div>
      </Card>

      <div style={{ padding: '8px 4px 4px', fontSize: 13, color: 'var(--color-muted-2)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 8 }}>{t('settings.appearance')}</div>
      <Card clip style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '16px 20px', borderTop: '1px solid var(--color-border-sm)' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 14.5 }}>{t('settings.darkMode')}</div>
            <div style={{ fontSize: 12.5, color: 'var(--color-muted)', marginTop: 2 }}>{t('settings.darkModeDesc')}</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Toggle on={isDark} onToggle={() => onToggleSetting('darkMode')} label={t('settings.darkMode')} />
          </div>
        </div>
        {/* Language row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '16px 20px', borderTop: '1px solid var(--color-border-sm)' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 14.5 }}>{t('settings.language')}</div>
          </div>
          <select
            aria-label={t('settings.language')}
            value={i18nInstance.language?.split('-')[0] === 'fr' ? 'fr' : 'en'}
            onChange={e => onChangeLanguage?.(e.target.value)}
            style={{ padding: '8px 32px 8px 12px', borderRadius: 10, border: '1px solid var(--color-border-btn)', background: 'var(--color-surface-row)', color: 'var(--color-text)', fontSize: 14, fontWeight: 500, cursor: 'pointer', outline: 'none', appearance: 'auto' }}
          >
            <option value="en">English</option>
            <option value="fr">Français</option>
          </select>
        </div>
      </Card>

      <div style={{ padding: '8px 4px 4px', fontSize: 13, color: 'var(--color-muted-2)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 8 }}>{t('settings.notifications')}</div>
      <Section rows={PREF_ROWS} settings={settings} onToggleSetting={onToggleSetting} />

      <div style={{ padding: '8px 4px 4px', fontSize: 13, color: 'var(--color-muted-2)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 8 }}>{t('settings.playback')}</div>
      <Section rows={PLAYBACK_ROWS} settings={settings} onToggleSetting={onToggleSetting} />

      <div style={{ padding: '8px 4px 4px', fontSize: 13, color: 'var(--color-muted-2)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 8 }}>{t('settings.privacy')}</div>
      <Section rows={PRIVACY_ROWS} settings={settings} onToggleSetting={onToggleSetting} />

      <div style={{ padding: '8px 4px 4px', fontSize: 13, color: 'var(--color-muted-2)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 8 }}>{t('settings.import')}</div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: failedItems.length || failedOutItems.length ? 12 : 24 }}>
        <Button variant="secondary" size="lg" onClick={handleImport}>{importLabel ?? t('settings.importTVTime')}</Button>
        <Button variant="secondary" size="lg" onClick={handleImportOut}>{importOutLabel ?? t('settings.importTVTimeOut')}</Button>
      </div>
      {(failedItems.length > 0 || failedOutItems.length > 0) && (
        <div style={{ marginBottom: 24 }}>
          {[{ label: 'TVTime RGPD', items: failedItems }, { label: 'TVTime Out', items: failedOutItems }]
            .filter(g => g.items.length > 0)
            .map(g => (
              <div key={g.label} style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12.5, color: 'var(--color-muted)', marginBottom: 6 }}>
                  {t('settings.importFailed', { count: g.items.length, label: g.label })}
                </div>
                <textarea
                  readOnly
                  aria-label={t('settings.importFailed', { count: g.items.length, label: g.label })}
                  value={g.items.join('\n')}
                  onClick={e => e.target.select()}
                  style={{ width: '100%', minHeight: Math.min(g.items.length * 22, 180), resize: 'vertical', background: 'var(--color-surface-row)', border: '1px solid var(--color-border-btn)', borderRadius: 10, color: 'var(--color-muted)', fontSize: 13, padding: '10px 12px', fontFamily: 'monospace', boxSizing: 'border-box', cursor: 'text' }}
                />
              </div>
            ))}
        </div>
      )}

      <div style={{ padding: '8px 4px 4px', fontSize: 13, color: 'var(--color-muted-2)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 8 }}>{t('settings.data')}</div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <Button variant="secondary" size="lg" onClick={handleSync}>{syncLabel ?? t('settings.sync')}</Button>
        <Button variant="secondary" size="lg" onClick={handleRefreshAll}>{refreshLabel ?? t('settings.refresh')}</Button>
        <Button variant="secondary" size="lg" onClick={onMarkAll}>{t('settings.markAll')}</Button>
        <Button variant="dangerOutline" size="lg" onClick={onReset}>{t('settings.reset')}</Button>
        <Button variant="dangerOutline" size="lg" onClick={onClearAll}>{t('settings.clearAll')}</Button>
      </div>
      <div style={{ padding: '8px 4px 4px', fontSize: 13, color: 'var(--color-muted-2)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 8 }}>{t('settings.export')}</div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 32 }}>
        <Button variant="secondary" size="lg" onClick={onExportJSON}>{t('settings.exportJSON')}</Button>
        <Button variant="secondary" size="lg" onClick={onExportCSV}>{t('settings.exportCSV')}</Button>
      </div>

      <div style={{ padding: '8px 4px 4px', fontSize: 13, color: 'var(--color-muted-2)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 8 }}>{t('settings.about')}</div>
      <div style={{ display: 'flex', flexDirection: 'column', borderRadius: 14, border: '1px solid var(--color-border)', overflow: 'hidden', marginBottom: 24 }}>
        {[
          [t('settings.legalNotice'), '/legal'],
          [t('settings.privacy_policy'), '/privacy'],
          [t('settings.terms'), '/terms'],
        ].map(([label, href], i) => (
          <a key={href} href={href} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', fontSize: 14, color: 'var(--color-text)', textDecoration: 'none', background: 'var(--color-surface)', borderTop: i > 0 ? '1px solid var(--color-border)' : 'none' }}>
            <span>{label}</span>
            <span style={{ color: 'var(--color-muted-3)', fontSize: 16 }}>›</span>
          </a>
        ))}
      </div>

      <div style={{ padding: '8px 4px 4px', fontSize: 13, color: 'var(--color-muted-2)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 8 }}>{t('settings.feedback')}</div>
      <FeedbackSection profile={profile} />

      {/* Se déconnecter n'efface rien : hors de la zone de danger, en bouton neutre */}
      <div style={{ marginBottom: 24 }}>
        <Button variant="secondary" onClick={onLogout}>{t('settings.logout')}</Button>
      </div>

      <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: 24 }}>
        <div style={{ padding: '8px 4px 4px', fontSize: 13, color: 'var(--color-muted-2)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 12 }}>{t('settings.dangerZone')}</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Button variant="dangerOutline" onClick={() => setDeleteOpen(true)}>{t('settings.deleteAccount')}</Button>
        </div>
      </div>
    </div>
  )
}
