// Chargement des fiches du catalogue partagé, avec cache local : une fiche déjà connue n'est pas relue
// tant qu'elle n'est pas périmée. Les lectures serveur ne portent que sur les fiches manquantes.
import { collection, documentId, getDocs, query, where } from 'firebase/firestore'

const CATALOG_MAX_AGE_MS = 24 * 60 * 60 * 1000
const IN_LIMIT = 30
const key = (id) => `cat:${id}`

// ids : ids de catalogue à charger · force : ids à relire même si le cache est récent
// cacheOnly : ce que l'appareil connaît déjà, même périmé, sans réseau
// maxAgeMs : durée de validité du cache, nombre ou fonction (fiche) => durée (ex. courte pour une série en diffusion)
export async function loadCatalog(db, ids, cache, { now = Date.now(), maxAgeMs = CATALOG_MAX_AGE_MS, force = [], cacheOnly = false } = {}) {
  const unique = [...new Set(ids)]
  const forced = new Set(force)
  const result = {}
  const toFetch = []

  // Lectures du cache puis lots serveur en parallèle : une grosse bibliothèque (écran Statistiques) = des
  // milliers de fiches, les lire une par une se voit
  const cached = await Promise.all(unique.map((id) => cache.get(key(id))))
  unique.forEach((id, i) => {
    const entry = cached[i]
    if (entry?.doc) result[id] = entry.doc
    const ttl = typeof maxAgeMs === 'function' ? maxAgeMs(entry?.doc) : maxAgeMs
    // « Absente » n'est jamais tenu pour acquis : la fiche est souvent créée juste après (ajout d'une œuvre nouvelle)
    const fresh = entry?.doc && now - entry.at < ttl
    if (!fresh || forced.has(id)) toFetch.push(id)
  })

  if (cacheOnly) return { catalog: result, fetched: 0 }

  let fetched = 0
  const chunks = []
  for (let i = 0; i < toFetch.length; i += IN_LIMIT) chunks.push(toFetch.slice(i, i + IN_LIMIT))
  await Promise.all(chunks.map(async (chunk) => {
    const snap = await getDocs(query(collection(db, 'catalog'), where(documentId(), 'in', chunk)))
    fetched += snap.size
    const found = new Set()
    const entries = []
    snap.forEach((d) => {
      found.add(d.id)
      result[d.id] = d.data()
      entries.push([key(d.id), { doc: d.data(), at: now }])
    })
    // fiche absente du serveur : on garde l'ancienne version si on en avait une
    chunk.filter((id) => !found.has(id)).forEach((id) => entries.push([key(id), { doc: result[id] ?? null, at: now }]))
    await cache.setMany(entries)
  }))
  return { catalog: result, fetched }
}
