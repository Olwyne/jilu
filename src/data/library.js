// Synchronisation « par delta » de la bibliothèque v2 : au démarrage, on part du cache local (0 lecture)
// et on ne lit sur le serveur que les documents modifiés depuis la dernière synchronisation.
import { collection, getDocsFromServer, orderBy, query, where, writeBatch } from 'firebase/firestore'

// Les horloges des appareils diffèrent un peu : on relit une petite fenêtre de recouvrement.
export const OVERLAP_MS = 10 * 60 * 1000
// Filet de sécurité (horloge très décalée, document manqué) : relecture complète une fois par semaine.
export const FULL_RESYNC_MS = 7 * 24 * 60 * 60 * 1000

const docKey = (uid, id) => `lib:${uid}:${id}`
const metaKey = (uid) => `libmeta:${uid}`

// Âge au-delà duquel une trace de suppression est effacée pour de bon (large marge sur FULL_RESYNC_MS)
export const TOMBSTONE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

// purge : efface les vieilles traces de suppression (sa propre bibliothèque seulement)
export async function syncLibrary(db, uid, cache, { now = Date.now(), purge = false } = {}) {
  const meta = (await cache.get(metaKey(uid))) || { lastSync: 0, fullSyncAt: 0 }
  const full = now - meta.fullSyncAt > FULL_RESYNC_MS
  const since = full ? 0 : meta.lastSync

  // FromServer : hors ligne, getDocs répond « aucun changement » ; la relecture complète viderait alors le cache
  const snap = await getDocsFromServer(query(
    collection(db, 'users', uid, 'library'),
    where('updatedAt', '>', since),
    orderBy('updatedAt'),
  ))

  const upserts = []
  const removals = []
  let maxUpdated = 0
  snap.forEach((d) => {
    const data = d.data()
    maxUpdated = Math.max(maxUpdated, data.updatedAt || 0)
    if (data.deleted) removals.push(docKey(uid, d.id))
    else upserts.push([docKey(uid, d.id), { ...data, id: d.id }])
  })

  // Traces de suppression de plus de 30 jours : plus aucun appareil n'en a besoin (au-delà de FULL_RESYNC_MS il relit tout). Au mieux : un échec ne bloque pas la synchro.
  if (full && purge) {
    const old = snap.docs.filter((d) => d.data().deleted && now - (d.data().updatedAt || 0) > TOMBSTONE_MAX_AGE_MS)
    for (let i = 0; i < old.length; i += 400) {
      const batch = writeBatch(db)
      old.slice(i, i + 400).forEach((d) => batch.delete(d.ref))
      await batch.commit().catch((e) => console.warn('[data] purge', e))
    }
  }

  const prefix = `lib:${uid}:`
  if (full) await cache.clear(prefix) // relecture complète : repartir d'un cache propre (retire aussi les fantômes)
  if (upserts.length) await cache.setMany(upserts)
  if (removals.length) await cache.deleteMany(removals)
  // Si l'horloge de cet appareil retarde sur celle d'un document, on s'aligne sur le document.
  await cache.set(metaKey(uid), {
    lastSync: Math.max(now, maxUpdated) - OVERLAP_MS,
    fullSyncAt: full ? now : meta.fullSyncAt,
  })

  return { library: await readLibrary(cache, uid), fetched: snap.size, full }
}

async function readLibrary(cache, uid) {
  const prefix = `lib:${uid}:`
  return Object.fromEntries((await cache.entries(prefix)).map(([k, v]) => [k.slice(prefix.length), v]))
}

// Copie locale telle quelle, sans réseau ; null si ce compte n'a jamais été synchronisé sur cet appareil
export async function cachedLibrary(cache, uid) {
  return (await cache.get(metaKey(uid))) ? readLibrary(cache, uid) : null
}

// À la déconnexion : la bibliothèque est privée, on ne la laisse pas sur l'appareil.
export async function clearLibraryCache(cache, uid) {
  await cache.clear(`lib:${uid}:`)
  await cache.delete(metaKey(uid))
}
