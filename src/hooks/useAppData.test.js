import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

const snapshotCallbacks = []
const firestore = vi.hoisted(() => ({ setDoc: vi.fn(async () => {}), deleteField: vi.fn(() => 'DELETE') }))
vi.mock('../firebase', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: (...a) => a,
  onSnapshot: (ref, onNext, onError) => { snapshotCallbacks.push({ onNext, onError }); return () => {} },
  setDoc: firestore.setDoc,
  deleteField: firestore.deleteField,
}))
const mods = vi.hoisted(() => ({
  cache: { get: vi.fn(), set: vi.fn(async () => {}), delete: vi.fn(async () => {}), setMany: vi.fn(async () => {}), deleteMany: vi.fn(async () => {}) },
  syncLibrary: vi.fn(),
  cachedLibrary: vi.fn(),
  clearLibraryCache: vi.fn(async () => {}),
  loadCatalog: vi.fn(),
  commitPlan: vi.fn(async () => ({ writes: 1 })),
  requestCatalogRefresh: vi.fn(),
  requestCatalogCreation: vi.fn(),
}))
vi.mock('../data/cache.js', () => ({ createCache: async () => mods.cache }))
vi.mock('../data/library.js', () => ({ syncLibrary: mods.syncLibrary, cachedLibrary: mods.cachedLibrary, clearLibraryCache: mods.clearLibraryCache }))
vi.mock('../data/catalog.js', () => ({ loadCatalog: mods.loadCatalog }))
vi.mock('../data/writeV2.js', async (orig) => ({ ...(await orig()), commitPlan: mods.commitPlan }))
vi.mock('../data/refreshClient.js', () => ({
  requestCatalogRefresh: mods.requestCatalogRefresh,
  requestCatalogCreation: mods.requestCatalogCreation,
  REFRESHABLE_SOURCES: ['tmdb', 'anilist', 'anilist-manga', 'deezer'],
  AUTO_REFRESH_MIN_AGE_MS: 24 * 3600 * 1000,
}))

import { useAppData, clearLocalCaches } from './useAppData.js'

const season = (n, c) => ({ n, name: null, episodes: Array.from({ length: c }, (_, i) => ({ n: i + 1, title: `E${i + 1}`, air: 1000 })) })
const lib = (id, over = {}) => ({ id, catalogId: id, title: `T ${id}`, status: 'en_cours', eps: {}, watchedCount: 0, updatedAt: 1, ...over })
const cat = (id, over = {}) => ({ id, source: 'tmdb', sourceId: 1, title: `T ${id}`, category: 'series', seasons: [season(1, 2)], ended: false, refreshedAt: 0, ...over })

beforeEach(() => {
  vi.clearAllMocks()
  snapshotCallbacks.length = 0
  mods.syncLibrary.mockResolvedValue({ library: { a: lib('a'), z: lib('z', { status: 'termine' }) }, fetched: 2 })
  mods.loadCatalog.mockImplementation(async (db, ids) => ({ catalog: Object.fromEntries(ids.map((id) => [id, cat(id)])), fetched: ids.length }))
  mods.requestCatalogRefresh.mockResolvedValue({ status: 'refreshed' })
  mods.cachedLibrary.mockResolvedValue(null)
  mods.cache.get.mockResolvedValue(undefined)
})

async function mount(mainDoc = { settings: { darkMode: false }, profile: { handle: 'moi' }, ratings: { 'w:ignore': 1 } }) {
  const hook = renderHook(() => useAppData({ uid: 'u1' }))
  await waitFor(() => expect(snapshotCallbacks.length).toBe(1))
  act(() => { snapshotCallbacks[0].onNext({ exists: () => true, data: () => mainDoc }) })
  await waitFor(() => expect(hook.result.current.loading).toBe(false))
  return hook
}

describe('useAppData : lecture', () => {
  it('charge la bibliothèque et le catalogue des œuvres en cours seulement', async () => {
    const { result } = await mount()
    expect(mods.loadCatalog.mock.calls[0][1]).toEqual(['a'])
    expect(result.current.data.works.a.seasons).toHaveLength(1)
    expect(result.current.data.works.z.seasons).toBeUndefined()   // résumé seulement : épisodes à la demande
    expect(result.current.data.settings.darkMode).toBe(false)     // le reste vient du document utilisateur
    expect(result.current.data.ratings).toEqual({})               // les notes viennent de la bibliothèque
  })

  it('charge les épisodes à la demande et pour l’export complet', async () => {
    const { result } = await mount()
    await act(async () => { await result.current.ensureWorkCatalog('z') })
    expect(result.current.data.works.z.seasons).toHaveLength(1)
    const full = await result.current.getFullData()
    expect(full.works.a.seasons).toBeDefined()
    expect(full.works.z.seasons).toBeDefined()
  })

  it('retire l’e-mail du document utilisateur', async () => {
    await mount({ profile: { handle: 'moi', email: 'a@b.c' } })
    expect(firestore.setDoc).toHaveBeenCalledWith(expect.anything(), { profile: { email: 'DELETE' } }, { merge: true })
  })

  it('signale une erreur de chargement', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mods.syncLibrary.mockRejectedValue(new Error('permission-denied'))
    const { result } = renderHook(() => useAppData({ uid: 'u1' }))
    await waitFor(() => expect(result.current.error?.message).toBe('permission-denied'))
    expect(result.current.loading).toBe(false)
  })
})

describe('useAppData : affichage du cache avant la réponse du serveur', () => {
  let reply
  const fromServer = (main) => act(async () => {
    snapshotCallbacks[0].onNext({ exists: () => true, data: () => main })
    reply({ library: { a: lib('a', { eps: { '1-1': 7 }, watchedCount: 1 }) }, fetched: 1 })
  })
  async function openFromCache() {
    mods.cache.get.mockResolvedValue({ profile: { handle: 'moi' }, settings: { darkMode: false }, feed: [] })
    mods.cachedLibrary.mockResolvedValue({ a: lib('a') })
    mods.syncLibrary.mockImplementation(() => new Promise((r) => { reply = r }))
    const hook = renderHook(() => useAppData({ uid: 'u1' }))
    await waitFor(() => expect(hook.result.current.loading).toBe(false))
    return hook
  }

  it('affiche le cache sans réseau, puis ce que le serveur renvoie', async () => {
    const { result } = await openFromCache()
    expect(result.current.synced).toBe(false)
    expect(result.current.data.profile.handle).toBe('moi')
    expect(result.current.data.works.a.seasons).toHaveLength(1)
    expect(mods.loadCatalog.mock.calls.every((c) => c[3].cacheOnly)).toBe(true)
    await fromServer({ profile: { handle: 'nouveau' } })
    expect(result.current.synced).toBe(true)
    expect(result.current.data.profile.handle).toBe('nouveau')
    expect(result.current.data.watched).toEqual({ 'a-1-1': 7 })
    expect(mods.cache.set).toHaveBeenCalledWith('main:u1', { profile: { handle: 'nouveau' } })
  })

  it('une action attend le serveur et part de ses données', async () => {
    const { result } = await openFromCache()
    let done
    act(() => { done = result.current.writeLibrary({ set: { a: { 'eps.1-2': 9 } } }) })
    expect(mods.commitPlan).not.toHaveBeenCalled()
    await fromServer({ profile: { handle: 'moi' } })
    await act(() => done)
    expect(mods.commitPlan.mock.calls[0][2].patches.a).toMatchObject({ 'eps.1-2': 9, watchedCount: 2 })
  })

  it('un champ changé sur un autre appareil n’est pas écrasé ; un champ inchangé est écrit', async () => {
    const { result } = await openFromCache()
    let stale, ok
    act(() => {
      stale = result.current.mutate({ feed: [{ id: 'ici' }] }).catch((e) => e)
      ok = result.current.mutate({ settings: { darkMode: true } })
    })
    await fromServer({ settings: { darkMode: false }, feed: [{ id: 'ailleurs' }] })
    await act(async () => { expect((await stale).message).toBe('changed-elsewhere'); await ok })
    expect(firestore.setDoc.mock.calls.map((c) => c[1])).toEqual([{ settings: { darkMode: true } }])
    expect(result.current.data.feed).toEqual([{ id: 'ailleurs' }])
    expect(result.current.saveError).not.toBeNull()
  })

  it('hors ligne : un document « absent » n’est pas pris pour un compte vide, l’action en attente échoue', async () => {
    const { result } = await openFromCache()
    let write
    act(() => { write = result.current.mutate({ settings: {} }).catch((e) => e) })
    await act(async () => { snapshotCallbacks[0].onNext({ exists: () => false, metadata: { fromCache: true } }) })
    expect((await write).message).toBe('offline')
    expect(result.current.error?.message).toBe('offline')
    expect(mods.cache.set).not.toHaveBeenCalled()
    expect(firestore.setDoc).not.toHaveBeenCalled()
  })

  it('déconnexion : la copie du document utilisateur est effacée aussi', async () => {
    await clearLocalCaches('u1')
    expect(mods.cache.delete).toHaveBeenCalledWith('main:u1')
  })
})

describe('useAppData : écriture', () => {
  it('cocher un épisode : 1 fiche écrite (épisode + compteur), rien dans le document utilisateur', async () => {
    const { result } = await mount()
    await act(async () => { await result.current.writeLibrary({ set: { a: { 'eps.1-1': 123 } } }) })
    expect(result.current.data.watched).toEqual({ 'a-1-1': 123 })
    expect(mods.commitPlan).toHaveBeenCalledTimes(1)
    expect(mods.commitPlan.mock.calls[0][2].patches.a).toMatchObject({ 'eps.1-1': 123, watchedCount: 1 })
    expect(firestore.setDoc).not.toHaveBeenCalled()
    expect(mods.cache.setMany).toHaveBeenCalled()
  })

  it('réglages : seul le document utilisateur est écrit', async () => {
    const { result } = await mount()
    await act(async () => { await result.current.mutate({ settings: { darkMode: true } }) })
    expect(mods.commitPlan).not.toHaveBeenCalled()
    expect(firestore.setDoc).toHaveBeenCalledWith(expect.anything(), { settings: { darkMode: true } }, { merge: true })
  })

  it('avis personnel : écrit dans la bibliothèque et recopié pour le fil d’amis', async () => {
    const { result } = await mount()
    const review = { id: 'a', note: 'top', rating: 5, ts: 9 }
    await act(async () => { await result.current.writeLibrary({ set: { a: { personalReview: review } } }, { reviews: [review] }) })
    expect(mods.commitPlan.mock.calls[0][2].patches.a.personalReview).toEqual(review)
    expect(firestore.setDoc).toHaveBeenCalledWith(expect.anything(), { reviews: [review] }, { merge: true })
    expect(result.current.data.reviews).toEqual([review])
  })

  it('écriture refusée : remonte l’erreur et l’écran revient exactement à l’état enregistré', async () => {
    const { result } = await mount()
    mods.commitPlan.mockRejectedValueOnce(new Error('quota'))
    await act(async () => { await expect(result.current.writeLibrary({ set: { a: { favorite: true } } })).rejects.toThrow('quota') })
    await waitFor(() => expect(result.current.saveError?.message).toBe('quota'))
    expect(result.current.data.favorites).toEqual({})
    expect(result.current.error).toBeNull() // pas un échec de chargement : l'app reste utilisable
    await act(async () => { await result.current.writeLibrary({ set: { a: { 'eps.1-1': 5 } } }) })
    expect(mods.commitPlan.mock.calls[1][2].patches.a).toMatchObject({ watchedCount: 1 }) // repart de l'état enregistré
  })

  it('écriture refusée : une autre action réussie entre-temps reste à l’écran', async () => {
    const { result } = await mount()
    let refuse
    mods.commitPlan.mockImplementationOnce(() => new Promise((_, reject) => { refuse = reject }))
    let first
    act(() => { first = result.current.writeLibrary({ set: { a: { favorite: true } } }).catch(() => {}) })
    await act(async () => { await result.current.writeLibrary({ set: { z: { favorite: true } } }) })
    await act(async () => { refuse(new Error('quota')); await first })
    expect(result.current.data.favorites).toEqual({ z: true })
  })

  it('synchronisation en cours : elle n’efface pas une action faite pendant ce temps', async () => {
    const { result } = await mount()
    let reply
    mods.syncLibrary.mockImplementationOnce(() => new Promise((r) => { reply = r }))
    const later = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 10 * 60 * 1000)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    later.mockRestore()
    expect(mods.syncLibrary).toHaveBeenCalledTimes(2)
    await act(async () => { await result.current.writeLibrary({ set: { a: { favorite: true } } }) })
    await act(async () => { reply({ library: { a: lib('a') }, fetched: 0 }) })
    expect(result.current.data.favorites).toEqual({ a: true })
  })

  it('document utilisateur refusé après une bibliothèque enregistrée : la bibliothèque reste à jour', async () => {
    const { result } = await mount()
    firestore.setDoc.mockRejectedValueOnce(new Error('denied'))
    const review = { id: 'a', note: 'top', rating: 5, ts: 9 }
    await act(async () => { await expect(result.current.writeLibrary({ set: { a: { personalReview: review } } }, { reviews: [review] })).rejects.toThrow('denied') })
    expect(result.current.data.reviews).toEqual([review]) // déjà écrit dans library/a
  })

  it('fiche partagée : créée par le serveur puis lue ; le client n’en écrit aucune', async () => {
    const { result } = await mount()
    mods.requestCatalogCreation.mockResolvedValue({ n: 'created', x: 'not_found' })
    let docs
    await act(async () => { docs = await result.current.createCatalogDocs(['n', 'x']) })
    expect(mods.loadCatalog).toHaveBeenLastCalledWith(expect.anything(), ['n'], expect.anything(), { force: ['n'] })
    expect(Object.keys(docs)).toEqual(['n'])
    const w = { ...docs.n, status: 'a_voir', added: 1 }
    await act(async () => { await result.current.writeLibrary({ add: { n: w } }) })
    expect(result.current.data.works.n.seasons).toHaveLength(1) // épisodes disponibles tout de suite
  })

  it('serveur indisponible à la création : l’erreur est signalée', async () => {
    const { result } = await mount()
    mods.requestCatalogCreation.mockRejectedValue(new Error('offline'))
    await act(async () => { await expect(result.current.createCatalogDocs(['n'])).rejects.toThrow('offline') })
    await waitFor(() => expect(result.current.saveError?.message).toBe('offline'))
  })

  it('œuvre locale (import sans correspondance) : fiche écrite par le client, visible tout de suite', async () => {
    const { result } = await mount()
    const w = { id: 'ma-serie', source: 'tmdb', title: 'Ma série', category: 'series', seasons: [season(1, 2)], status: 'a_voir', added: 1 }
    await act(async () => { await result.current.writeLibrary({ add: { 'ma-serie': w } }) })
    expect(Object.keys(mods.commitPlan.mock.calls[0][2].catalogCreates)).toEqual(['local-u1-ma-serie'])
    expect(result.current.data.works['ma-serie'].seasons).toHaveLength(1)
  })
})

describe('useAppData : rafraîchissement côté serveur', () => {
  it('une œuvre : demande au serveur puis relit la fiche', async () => {
    mods.loadCatalog.mockImplementation(async (db, ids, cache, opts) => ({ catalog: Object.fromEntries(ids.map((id) => [id, cat(id, { title: opts?.force ? 'Rafraîchie' : `T ${id}` })])) }))
    const { result } = await mount()
    await act(async () => { await result.current.refreshWork('a') })
    expect(mods.requestCatalogRefresh).toHaveBeenCalledWith('a', { minAgeMs: undefined })
    await waitFor(() => expect(result.current.data.works.a.title).toBe('Rafraîchie'))
  })

  it('ne demande rien pour une œuvre sans source rafraîchissable', async () => {
    mods.syncLibrary.mockResolvedValue({ library: { g: lib('g') }, fetched: 1 })
    mods.loadCatalog.mockImplementation(async () => ({ catalog: { g: cat('g', { source: 'rawg' }) } }))
    const { result } = await mount()
    await act(async () => { await result.current.refreshWork('g') })
    expect(mods.requestCatalogRefresh).not.toHaveBeenCalled()
  })

  it('automatique : au plus 5 œuvres en diffusion, les plus anciennes d’abord, fraîcheur 24 h', async () => {
    const ids = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7']
    mods.syncLibrary.mockResolvedValue({ library: Object.fromEntries(ids.map((id) => [id, lib(id)])), fetched: 7 })
    mods.loadCatalog.mockImplementation(async (db, want) => ({ catalog: Object.fromEntries(want.map((id) => [id, cat(id, { refreshedAt: 1000 - Number(id.slice(1)) })])) }))
    const { result } = await mount()
    await act(async () => { await result.current.refreshStale() })
    const asked = mods.requestCatalogRefresh.mock.calls.map((c) => c[0])
    expect(asked).toEqual(['a7', 'a6', 'a5', 'a4', 'a3'])
    expect(mods.requestCatalogRefresh.mock.calls[0][1]).toEqual({ minAgeMs: 24 * 3600 * 1000 })
  })

  it('automatique : ignore les œuvres terminées, récemment rafraîchies ou finies de diffuser', async () => {
    mods.syncLibrary.mockResolvedValue({ library: { fresh: lib('fresh'), done: lib('done'), old: lib('old') }, fetched: 3 })
    mods.loadCatalog.mockImplementation(async () => ({ catalog: {
      fresh: cat('fresh', { refreshedAt: Date.now() }),
      done: cat('done', { ended: true, refreshedAt: 0 }),
      old: cat('old', { refreshedAt: 0 }),
    } }))
    const { result } = await mount()
    await act(async () => { await result.current.refreshStale() })
    expect(mods.requestCatalogRefresh.mock.calls.map((c) => c[0])).toEqual(['old'])
  })

  it('manuel : les œuvres en diffusion de toute la bibliothèque, avec progression', async () => {
    const { result } = await mount()
    const progress = vi.fn()
    await act(async () => { await result.current.refreshAll(progress) })
    expect(mods.requestCatalogRefresh).toHaveBeenCalledTimes(2) // a et z : toutes deux « ended: false » ici
    expect(progress).toHaveBeenCalledWith(expect.stringContaining('updated'))
  })

  it('une panne du serveur n’interrompt pas les autres', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mods.requestCatalogRefresh.mockRejectedValueOnce(new Error('502')).mockResolvedValue({ status: 'refreshed' })
    const { result } = await mount()
    let out
    await act(async () => { out = await result.current.refreshAll() })
    expect(out.refreshed).toHaveLength(1)
  })
})
