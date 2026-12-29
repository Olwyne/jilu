// Données de l'application : catalogue partagé + une fiche de bibliothèque par œuvre (modèle v2).
//  - lecture : cache local affiché tout de suite, puis synchronisation par delta (src/data/library.js), catalogue chargé à la demande
//  - écriture : une écriture par document touché (src/data/writeV2.js) ; le document utilisateur ne garde que
//    les réglages, le profil, le fil d'activité… (et une copie des avis personnels pour le fil d'amis)
//  - rafraîchissement des fiches : toujours côté serveur (api/refresh-work), jamais par chaque navigateur
import { useEffect, useRef, useState } from 'react'
import { doc, onSnapshot, setDoc, deleteField } from 'firebase/firestore'
import { db } from '../firebase'
import { createCache } from '../data/cache.js'
import { syncLibrary, cachedLibrary, clearLibraryCache } from '../data/library.js'
import { loadCatalog } from '../data/catalog.js'
import { assembleData, catalogIdsNeededAtStartup } from '../data/assemble.js'
import { buildPlan, applyPlanToLibrary, commitPlan, isEmptyPlan } from '../data/writeV2.js'
import { requestCatalogRefresh, requestCatalogCreation, REFRESHABLE_SOURCES, AUTO_REFRESH_MIN_AGE_MS } from '../data/refreshClient.js'
import { deepEqual } from '../data/libraryDocs.js'
import { clean } from '../lib/catalogUtils.js'
import i18n from '../i18n/index.js'

const EMPTY_DATA = {
  works: {}, watched: {}, rewatch: {}, ratings: {}, reviews: [],
  settings: { publicProfile: false, darkMode: true, language: null, goals: {} },
  profile: { name: '', handle: '', email: '', memberSince: '' },
  feed: [], games: {}, favorites: {},
}

const CACHE_NAME = 'jilu-v3' // v3 : spéciaux d'animé passés en saison 0, les fiches en cache (jusqu'à 30 jours) sont à relire
const mainKey = (uid) => `main:${uid}` // copie locale du document utilisateur
const DAY = 24 * 60 * 60 * 1000
const MONTH = 30 * DAY
const RESYNC_AFTER_MS = 2 * 60 * 1000
// Une série encore en diffusion peut changer chaque jour ; une œuvre terminée (ou un film) ne bouge pratiquement plus
const catalogTtl = (doc) => (doc?.ended === false ? DAY : MONTH)
// Ces données vivent dans la bibliothèque (une fiche par œuvre), pas dans le document utilisateur
const LIBRARY_KEYS = ['works', 'watched', 'ratings', 'favorites', 'games', 'reviews']
const AUTO_REFRESH_PER_SESSION = 5
const MANUAL_REFRESH_LIMIT = 100

export async function clearLocalCaches(uid) {
  const cache = await createCache(CACHE_NAME)
  await clearLibraryCache(cache, uid)
  await cache.delete(mainKey(uid))
}

export function useAppData(user) {
  const [data, setData] = useState(EMPTY_DATA)
  const [loading, setLoading] = useState(true)   // rien à afficher
  const [synced, setSynced] = useState(false)    // le serveur a répondu (avant : affichage du cache local)
  const [error, setError] = useState(null)         // chargement impossible
  const [saveError, setSaveError] = useState(null) // dernière écriture refusée
  const dataRef = useRef(data)
  dataRef.current = data
  const st = useRef({ cache: null, library: {}, catalog: {}, main: {}, loaded: { main: false, library: false }, fresh: { main: false, library: false }, lastSync: 0, writes: 0, pending: 0 })
  const uid = user?.uid

  function compute() {
    const s = st.current
    const assembled = assembleData({ library: s.library, catalog: s.catalog })
    const main = Object.fromEntries(Object.entries(s.main).filter(([k]) => !LIBRARY_KEYS.includes(k) && k !== 'works' && k !== 'watched'))
    return { ...EMPTY_DATA, ...main, ...assembled }
  }

  function rebuild() {
    const s = st.current
    if (!s.loaded.main || !s.loaded.library) return
    setData(compute())
    setLoading(false)
  }

  async function loadStartupCatalog(library, options) {
    const s = st.current
    const { catalog } = await loadCatalog(db, catalogIdsNeededAtStartup(library), s.cache, { maxAgeMs: catalogTtl, ...options })
    s.catalog = { ...s.catalog, ...catalog }
  }

  // Une écriture demandée sur l'affichage du cache attend la réponse du serveur. `patch` (document utilisateur)
  // réécrit des champs entiers : refusé si un autre appareil les a changés, sinon il effacerait ce changement.
  async function whenSynced(patch = {}) {
    const s = st.current
    if (s.fresh.main && s.fresh.library) return
    const shown = s.main
    try {
      await s.ready
      if (Object.keys(patch).some((k) => !deepEqual(shown[k], s.main[k]))) throw new Error('changed-elsewhere')
    } catch (e) {
      setSaveError(e)
      throw e
    }
  }

  useEffect(() => {
    if (!uid) return
    const s = st.current
    let cancelled = false
    s.loaded = { main: false, library: false }
    s.fresh = { main: false, library: false }
    setSynced(false)
    let ready, failed
    s.ready = new Promise((resolve, reject) => { ready = resolve; failed = reject })
    s.ready.catch(() => {}) // sans écriture en attente, l'échec est déjà signalé par `error`
    const fail = (e) => { failed(e); setError(e); setLoading(false) }
    const answered = (part) => {
      s.loaded[part] = s.fresh[part] = true
      rebuild()
      if (s.fresh.main && s.fresh.library) { ready(); setSynced(true) }
    }
    const opening = createCache(CACHE_NAME)

    const userRef = doc(db, 'users', uid)
    const unsubMain = onSnapshot(
      userRef,
      (snap) => {
        // Hors ligne, un document jamais lu est annoncé « absent » : ce n'est pas un compte vide
        if (!snap.exists() && snap.metadata.fromCache) return fail(new Error('offline'))
        const raw = snap.exists() ? snap.data() : {}
        s.main = raw
        if (raw.profile && 'email' in raw.profile) {
          // L'e-mail vit dans Firebase Auth ; le retirer de Firestore (document lisible si profil public)
          const { email: _email, ...profile } = raw.profile
          s.main = { ...raw, profile }
          setDoc(userRef, { profile: { email: deleteField() } }, { merge: true }).catch(() => {})
        }
        answered('main')
        opening.then((cache) => cache.set(mainKey(uid), s.main)).catch(() => {})
      },
      fail,
    )

    ;(async () => {
      try {
        s.cache = await opening
        const [main, known] = await Promise.all([s.cache.get(mainKey(uid)), cachedLibrary(s.cache, uid)])
        if (cancelled) return
        if (main && known) {
          s.library = known
          await loadStartupCatalog(known, { cacheOnly: true })
          if (cancelled) return
          if (!s.loaded.main) s.main = main // la réponse du serveur a pu arriver avant
          s.loaded = { main: true, library: true }
          rebuild()
        }
        const { library } = await syncLibrary(db, uid, s.cache, { purge: true })
        if (cancelled) return
        s.library = library
        await loadStartupCatalog(library) // œuvres en cours / à voir : calendrier et « à rattraper »
        if (cancelled) return
        s.lastSync = Date.now()
        answered('library')
      } catch (e) {
        console.error('[data] chargement', e)
        fail(e)
      }
    })()

    // Autre appareil : au retour sur l'application, on récupère seulement ce qui a changé
    async function resync() {
      if (s.pending) return
      s.lastSync = Date.now()
      const writes = s.writes
      try {
        const { library } = await syncLibrary(db, uid, s.cache, { purge: true })
        if (cancelled) return
        // Une action faite pendant la lecture n'y figure pas : on garde l'écran, la prochaine fois reprendra tout
        if (s.writes !== writes) { s.lastSync = 0; return }
        s.library = library
        await loadStartupCatalog(library)
        rebuild()
      } catch (e) { console.error('[data] resynchronisation', e) }
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible' && s.fresh.library && Date.now() - s.lastSync > RESYNC_AFTER_MS) resync()
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      cancelled = true
      unsubMain()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [uid])

  // --- Catalogue à la demande (épisodes d'une fiche, statistiques…) ---
  async function ensureCatalog(catalogIds) {
    const s = st.current
    if (!s.cache) return
    const missing = [...new Set(catalogIds)].filter((id) => id && !s.catalog[id])
    if (!missing.length) return
    const { catalog } = await loadCatalog(db, missing, s.cache, { maxAgeMs: MONTH })
    if (Object.keys(catalog).length) {
      s.catalog = { ...s.catalog, ...catalog }
      rebuild()
    }
  }
  const libraryDocs = () => Object.values(st.current.library).filter((l) => l && !l.deleted && !l.orphanProgress && l.catalogId)
  const ensureAllCatalog = () => ensureCatalog(libraryDocs().map((l) => l.catalogId))
  const ensureProgressCatalog = () => ensureCatalog(libraryDocs().filter((l) => l.watchedCount > 0 && l.status !== 'termine').map((l) => l.catalogId))
  const ensureWorkCatalog = (workId) => ensureCatalog([st.current.library[workId]?.catalogId])

  // Relit des fiches depuis le serveur (après un rafraîchissement) et met l'affichage à jour
  async function reloadCatalog(catalogIds) {
    const s = st.current
    if (!s.cache || !catalogIds.length) return
    const { catalog } = await loadCatalog(db, catalogIds, s.cache, { force: catalogIds })
    s.catalog = { ...s.catalog, ...catalog }
    rebuild()
  }

  // --- Ajout : le serveur crée les fiches partagées manquantes depuis la source, puis on les lit ---
  // Retourne { id: fiche } pour les fiches disponibles (créées ou déjà présentes)
  async function createCatalogDocs(ids, { onProgress } = {}) {
    const s = st.current
    let results
    try {
      results = await requestCatalogCreation(ids, { onProgress })
    } catch (e) {
      setSaveError(e)
      throw e
    }
    const ready = ids.filter((id) => results[id] === 'created' || results[id] === 'exists')
    if (!ready.length || !s.cache) return {}
    const { catalog } = await loadCatalog(db, ready, s.cache, { force: ready })
    s.catalog = { ...s.catalog, ...catalog }
    return catalog
  }

  // --- Rafraîchissement : le serveur interroge les API une seule fois pour tous ---
  const refreshable = (w) => w?.sourceId != null && REFRESHABLE_SOURCES.includes(w.source)

  async function refreshCatalogDocs(catalogIds, { minAgeMs, onProgress } = {}) {
    const refreshed = []
    let done = 0
    for (const id of catalogIds) {
      onProgress?.(done, catalogIds.length)
      try {
        const res = await requestCatalogRefresh(id, { minAgeMs })
        if (res.status === 'refreshed') refreshed.push(id)
      } catch (e) { console.error('[refresh]', id, e) }
      done++
    }
    if (refreshed.length) await reloadCatalog(refreshed)
    return { refreshed, total: catalogIds.length }
  }

  // Une œuvre précise (menu ⋯ d'une fiche)
  async function refreshWork(workId) {
    const w = dataRef.current.works[workId]
    if (!refreshable(w)) return { refreshed: [], total: 0 }
    return refreshCatalogDocs([workId])
  }

  // Au démarrage : quelques œuvres en cours de diffusion dont la fiche date de plus d'un jour
  async function refreshStale() {
    const s = st.current
    const now = Date.now()
    const ids = libraryDocs()
      .filter((l) => (l.status === 'en_cours' || l.status === 'a_voir') && s.catalog[l.catalogId])
      .map((l) => s.catalog[l.catalogId])
      .filter((c) => refreshable(c) && c.ended !== true && now - (c.refreshedAt || 0) > AUTO_REFRESH_MIN_AGE_MS)
      .sort((a, b) => (a.refreshedAt || 0) - (b.refreshedAt || 0))
      .slice(0, AUTO_REFRESH_PER_SESSION)
      .map((c) => c.id)
    if (!ids.length) return { refreshed: [], total: 0 }
    return refreshCatalogDocs(ids, { minAgeMs: AUTO_REFRESH_MIN_AGE_MS })
  }

  // Bouton « rafraîchir les métadonnées » : les œuvres encore en diffusion de la bibliothèque
  async function refreshAll(onProgress) {
    await ensureAllCatalog()
    const s = st.current
    const ids = libraryDocs()
      .map((l) => s.catalog[l.catalogId])
      .filter((c) => refreshable(c) && c.ended !== true)
      .sort((a, b) => (a.refreshedAt || 0) - (b.refreshedAt || 0))
      .slice(0, MANUAL_REFRESH_LIMIT)
      .map((c) => c.id)
    if (!ids.length) { onProgress?.(i18n.t('refresh.none')); return { refreshed: [], total: 0 } }
    const res = await refreshCatalogDocs(ids, { onProgress: (done, total) => onProgress?.(i18n.t('refresh.progress', { done, total })) })
    onProgress?.(i18n.t('refresh.done', { count: res.refreshed.length, already: res.total - res.refreshed.length }))
    return res
  }

  // --- Écriture ---
  // Document utilisateur : réglages, profil, fil d'activité, copie des avis (lue par le fil d'amis)
  async function mutate(patch) {
    if (user) await whenSynced(patch)
    setData({ ...dataRef.current, ...patch })
    if (!user) return
    try {
      await setDoc(doc(db, 'users', uid), clean(patch), { merge: true })
    } catch (e) {
      setData(compute()) // écran = ce qui est réellement enregistré
      setSaveError(e)
      throw e
    }
  }

  // Bibliothèque : chaque action dit exactement ce qu'elle change (voir buildPlan)
  //   add : { id: œuvre } (+ extras { watchedDocs, main } pour un import) · set : { id: { champ | 'eps.1-3' : valeur | DELETE } }
  //   remove : [id] · mainPatch : à écrire en même temps dans le document utilisateur
  async function writeLibrary(ops, mainPatch) {
    if (!user) return
    await whenSynced(mainPatch)
    const s = st.current
    const plan = buildPlan({ uid, library: s.library, ...ops })
    if (isEmptyPlan(plan)) return mainPatch && mutate(mainPatch)
    const before = s.library
    s.library = applyPlanToLibrary(s.library, plan)
    s.writes++
    s.pending++
    // Fiches locales (imports sans correspondance) : écrites par le client, disponibles tout de suite.
    // Les fiches partagées viennent du serveur (createCatalogDocs), jamais de cette copie.
    s.catalog = { ...s.catalog, ...Object.fromEntries(Object.entries(plan.catalogCreates).filter(([id]) => id.startsWith('local-'))) }
    setData({ ...compute(), ...mainPatch })
    try {
      await commitPlan(db, uid, plan)
    } catch (e) {
      // Retour à l'état enregistré. (Un très gros lot, ex. import, a pu être écrit en partie : les fiches écrites
      // ont un updatedAt récent, la prochaine synchronisation par delta les reprend.)
      // Seulement les fiches de cette écriture : une autre, réussie entre-temps, reste à l'écran.
      s.library = { ...s.library }
      for (const id of [...Object.keys(plan.libraryCreates), ...Object.keys(plan.patches), ...plan.removes]) {
        if (before[id]) s.library[id] = before[id]
        else delete s.library[id]
      }
      setData(compute())
      setSaveError(e)
      throw e
    } finally {
      s.pending--
    }
    if (s.cache) {
      const touched = [...Object.keys(plan.libraryCreates), ...Object.keys(plan.patches)]
      await s.cache.setMany(touched.map((id) => [`lib:${uid}:${id}`, s.library[id]]))
      await s.cache.deleteMany(plan.removes.map((id) => `lib:${uid}:${id}`))
    }
    if (mainPatch) await mutate(mainPatch)
  }

  // Bouton « synchroniser » : repart du serveur (relecture complète de la bibliothèque)
  async function syncAll() {
    const s = st.current
    if (!user || !s.cache) return
    await clearLibraryCache(s.cache, uid)
    const { library } = await syncLibrary(db, uid, s.cache, { purge: true })
    s.library = library
    s.lastSync = Date.now()
    await loadStartupCatalog(library)
    rebuild()
  }

  return {
    data, loading, synced, error, saveError, mutate, writeLibrary, syncAll,
    // Données complètes (tous les épisodes chargés) pour l'export : indépendant du prochain rendu
    getFullData: async () => { await ensureAllCatalog(); return compute() },
    createCatalogDocs, ensureCatalog, ensureAllCatalog, ensureProgressCatalog, ensureWorkCatalog,
    refreshWork, refreshStale, refreshAll,
  }
}
