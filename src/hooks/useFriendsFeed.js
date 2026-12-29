import { useEffect, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../firebase'

const text = (v) => (typeof v === 'string' ? v : '')
const num = (v) => (Number.isFinite(v) ? v : null)

// Contenu écrit par un autre compte : on ne garde que les champs affichés, avec le bon type
export function friendItem(raw, _type, _uid, _handle) {
  return {
    _type, _uid, _handle,
    id: text(raw.id), workId: text(raw.workId), text: text(raw.text), note: text(raw.note),
    sNum: num(raw.sNum), eNum: num(raw.eNum), ts: num(raw.ts) ?? 0,
    rating: Math.min(5, Math.max(0, Math.round(num(raw.rating) ?? 0))),
  }
}

export function useFriendsFeed(following) {
  const [friendsFeed, setFriendsFeed] = useState([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const uids = Object.keys(following || {})
    if (!uids.length) { setFriendsFeed([]); return }

    setLoading(true)
    Promise.all(
      uids.map(async (uid) => {
        try {
          const snap = await getDoc(doc(db, 'users', uid))
          if (!snap.exists()) return []
          const d = snap.data()
          if (!d.settings?.publicProfile) return []
          const handle = text(d.profile?.handle) || following[uid]?.handle || uid
          const items = [
            ...(d.feed || []).map((f) => friendItem(f, 'comment', uid, handle)),
            ...(d.reviews || []).map((r) => friendItem(r, 'review', uid, handle)),
          ]
          return items
        } catch { return [] }
      })
    ).then((all) => {
      const flat = all.flat().sort((a, b) => b.ts - a.ts).slice(0, 50)
      setFriendsFeed(flat)
      setLoading(false)
    })
  }, [following])

  return { friendsFeed, loading }
}
