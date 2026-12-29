import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import JSZip from 'jszip'
import { importOps, parseCSV, prepareImport, useImport } from './useImport'
import { requestCatalogCreation } from '../data/refreshClient.js'

vi.mock('../catalog/tmdb.js', () => ({ tmdbFetch: vi.fn() }))
import { tmdbFetch } from '../catalog/tmdb.js'

const eps = (n) => Array.from({ length: n }, (_, i) => ({ n: i + 1 }))

describe('prepareImport : statut d’après la fiche du serveur, rien sans fiche', () => {
  it('série vue en partie : « en cours » (pas « terminé »), œuvre sans fiche écartée et signalée', async () => {
    const data = { works: {}, watched: {}, ratings: {}, favorites: {} }
    const show = (id) => ({ id, title: id, source: 'tmdb', sourceId: 1, status: 'en_cours', seasons: [{ n: 1, episodes: eps(1) }] })
    const failed = []
    const ops = await prepareImport(data, {
      works: { a: show('a'), b: show('b') },
      watched: { 'a-1-1': 5, 'b-1-1': 6 },
      ratings: {}, favorites: {},
    }, { createCatalogDocs: async () => ({ a: { seasons: [{ n: 1, episodes: eps(10) }], ended: true } }), failed })
    expect(ops.add.a.status).toBe('en_cours')
    expect(ops.add.b).toBeUndefined()
    expect(ops.extras.watchedDocs).toEqual({ a: { '1-1': 5 } })
    expect(failed).toEqual(['b'])
  })
})

describe('requestCatalogCreation', () => {
  it('redemande les fiches « pending » ; un paquet en erreur donne « failed » sans lever', async () => {
    const replies = [
      { ok: true, json: async () => ({ results: { a: 'created', b: 'pending' } }) },
      { ok: false, json: async () => ({}) },
    ]
    const calls = []
    const fetchImpl = async (_url, init) => { calls.push(JSON.parse(init.body).ids); return replies.shift() }
    const results = await requestCatalogCreation(['a', 'b'], { fetchImpl, getToken: async () => 't' })
    expect(calls).toEqual([['a', 'b'], ['b']])
    expect(results).toEqual({ a: 'created', b: 'failed' })
  })
})

describe('importOps : ce qu’un import ajoute, sans rien réécrire d’autre', () => {
  it('œuvres nouvelles complètes ; œuvres existantes : seulement les épisodes, notes, favoris et statuts nouveaux', () => {
    const data = {
      works: { old: { id: 'old', status: 'a_voir' } },
      watched: { 'old-1-1': 5 },
      ratings: { 'w:old': 3 },
      favorites: {},
    }
    const ops = importOps(data, {
      works: { old: { id: 'old', status: 'en_cours' }, 'new-show': { id: 'new-show', title: 'N' } },
      watched: { 'old-1-1': 5, 'old-1-2': 6, 'new-show-1-1': 7 },
      ratings: { 'w:old': 3, 's:old-1': 4, 'w:new-show': 5 },
      favorites: { old: true, 'new-show': true },
    })
    expect(ops.add).toEqual({ 'new-show': { id: 'new-show', title: 'N' } })
    expect(ops.set).toEqual({ old: { status: 'en_cours', 'eps.1-2': 6, 'ratings.s:1': 4, favorite: true } })
    expect(ops.extras).toEqual({
      watchedDocs: { 'new-show': { '1-1': 7 } },
      main: { ratings: { 'w:new-show': 5 }, favorites: { 'new-show': true } },
    })
  })
})

describe('parseCSV', () => {
  it('virgules, guillemets doublés et retours à la ligne dans un champ ; lignes vides ignorées', () => {
    const csv = 'name,note\r\n"Me, Myself","dit ""oui""\npuis non"\r\n\r\nTaille 12",ok\r\n'
    expect(parseCSV(csv)).toEqual([
      { name: 'Me, Myself', note: 'dit "oui"\npuis non' },
      { name: 'Taille 12"', note: 'ok' },
    ])
  })
})

describe('les deux imports TV Time, du fichier à l’écriture', () => {
  afterEach(() => vi.restoreAllMocks())

  const T = '2024-01-02T00:00:00Z'
  const ts = Date.parse(T)
  const SHOW = { id: 1, name: 'Série FR', first_air_date: '2010-05-01', genre_ids: [18], overview: 'o', poster_path: '/p.jpg' }
  const ANIME = { id: 2, name: 'Animé', first_air_date: '', genre_ids: [16], origin_country: ['JP'] }
  const MOVIE = { id: 3, title: 'Film FR', release_date: '1999-01-01', genre_ids: [28] }

  async function run(name, files, data = {}) {
    const zip = new JSZip()
    for (const [f, content] of Object.entries(files)) zip.file(f, typeof content === 'string' ? content : JSON.stringify(content))
    const file = await zip.generateAsync({ type: 'arraybuffer' })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function () { this.onchange({ target: { files: [file] } }) })
    const writeLibrary = vi.fn()
    const createCatalogDocs = vi.fn(async (ids) => Object.fromEntries(ids.map((id) => [id, { seasons: id.includes('movie') ? null : [{ n: 1, episodes: eps(3) }], ended: false }])))
    const failed = vi.fn(), status = vi.fn()
    const full = { works: {}, watched: {}, ratings: {}, favorites: {}, ...data }
    const { result } = renderHook(() => useImport(full, { writeLibrary, createCatalogDocs }))
    await result.current[name](status, failed)
    return { ops: writeLibrary.mock.calls[0]?.[0], failed: failed.mock.calls[0]?.[0], status: status.mock.calls.map((c) => c[0]) }
  }

  it('export RGPD (CSV) : épisodes, statut, favori, note par saison, films, titres introuvables', async () => {
    tmdbFetch.mockImplementation(async (path, { query }) => {
      if (query === 'Panne') throw new Error('502')
      return { results: { Serie: [SHOW], Anime: [ANIME], Film: [MOVIE] }[query] || [] }
    })
    const { ops, failed, status } = await run('importTVTime', {
      'followed_tv_show.csv': 'tv_show_name\nSerie\nAnime\nInconnue\nPanne',
      'user_show_special_status.csv': 'tv_show_name,status\nSerie,favorite\nAnime,for_later',
      'tracking-prod-records-v2.csv': `series_name,s_no,ep_no,created_at\nSerie,1,2,${T}\nSerie,1,1,${T}\nSerie,0,1,${T}\nAnime,1,1,${T}\nInconnue,1,1,${T}\nPanne,1,1,${T}\nPas suivie,1,1,${T}`,
      'tv_show_rate.csv': 'tv_show_name,rating\nSerie,4',
      'tracking-prod-records.csv': `movie_name,created_at\nFilm,${T}\nFilm perdu,${T}`,
    })
    expect(Object.keys(ops.add).sort()).toEqual(['tmdb-movie-3', 'tmdb-tv-1', 'tmdb-tv-2'])
    expect(ops.add['tmdb-tv-1']).toMatchObject({ source: 'tmdb', sourceId: 1, tmdbId: '1', title: 'Série FR', category: 'series', genre: 'Drame', year: 2010, status: 'en_cours', overview: 'o', poster: 'https://image.tmdb.org/t/p/w300/p.jpg' })
    expect(ops.add['tmdb-tv-2']).toMatchObject({ category: 'animes', year: 0, poster: null })
    expect(ops.add['tmdb-movie-3']).toMatchObject({ sourceId: 3, tmdbId: 'm3', title: 'Film FR', category: 'films', genre: 'Action', year: 1999, status: 'termine', seasons: null, release: ts, finishedAt: ts })
    expect(ops.extras.watchedDocs).toEqual({ 'tmdb-tv-1': { '1-1': ts, '1-2': ts }, 'tmdb-tv-2': { '1-1': ts } })
    expect(ops.extras.main).toEqual({ ratings: { 's:tmdb-tv-1-1': 4 }, favorites: { 'tmdb-tv-1': true } })
    expect(failed.sort()).toEqual(['Film perdu', 'Inconnue', 'Panne'])
    expect(status.at(-1)).toMatch(/2.*3.*1/)
  })

  it('export RGPD : une œuvre déjà présente reçoit seulement ses épisodes, sa note et son favori', async () => {
    tmdbFetch.mockResolvedValue({ results: [SHOW] })
    const { ops } = await run('importTVTime', {
      'tracking-prod-records-v2.csv': `series_name,s_no,ep_no,created_at\nSerie,1,1,${T}\nSerie,1,2,${T}`,
      'user_show_special_status.csv': 'tv_show_name,status\nSerie,favorite',
      'tv_show_rate.csv': 'tv_show_name,rating\nSerie,4',
    }, { works: { old: { id: 'old', tmdbId: '1', status: 'en_cours' } }, watched: { 'old-1-1': 5 } })
    expect(ops.add).toEqual({})
    expect(ops.set).toEqual({ old: { 'eps.1-2': ts, 'ratings.s:1': 4, favorite: true } })
  })

  it('films : la date manquante est complétée, une date connue reste, sans date dans l’export rien n’est inventé', async () => {
    tmdbFetch.mockImplementation(async (path, { query }) => ({ results: [{ id: Number(query), title: query }] }))
    const { ops } = await run('importTVTime', {
      'tracking-prod-records-v2.csv': 'series_name,s_no,ep_no,created_at',
      'tracking-prod-records.csv': `movie_name,created_at\n1,${T}\n2,${T}\n3,${T}\n4,`,
    }, { works: {
      'tmdb-movie-1': { id: 'tmdb-movie-1', category: 'films', status: 'termine' },
      'tmdb-movie-2': { id: 'tmdb-movie-2', category: 'films', status: 'termine', finishedAt: 5 },
      'tmdb-movie-3': { id: 'tmdb-movie-3', category: 'films', status: 'a_voir' },
    } })
    expect(ops.set).toEqual({ 'tmdb-movie-1': { finishedAt: ts } })
    expect(ops.add['tmdb-movie-4'].finishedAt).toBeUndefined()
  })

  it('export RGPD sans historique : rien n’est écrit', async () => {
    const { ops, status } = await run('importTVTime', { 'autre.csv': 'a' })
    expect(ops).toBeUndefined()
    expect(status).toHaveLength(3)
  })

  it('TV Time Out (JSON) : identifiants tvdb/imdb, œuvre locale sans correspondance, favori d’une œuvre présente', async () => {
    tmdbFetch.mockImplementation(async (path, { query }) => {
      if (path === '/find/10') return { tv_results: [SHOW] }
      if (path === '/find/20') return { tv_results: [ANIME] }
      if (path === '/find/tt3') return { movie_results: [MOVIE] }
      if (path === '/find/99') throw new Error('502')
      return { results: query === 'Par titre' ? [{ id: 4, title: 'Par titre' }] : [] }
    })
    const season = [{ number: 1, episodes: [{ number: 1, name: 'Pilote', is_watched: true, watched_at: T }, { number: 2, is_watched: false }] }]
    const { ops, failed, status } = await run('importTVTimeOut', {
      'tvtime-series-1.json': [
        { id: { tvdb: 10 }, title: 'S', status: 'stopped', is_favorite: true, seasons: season },
        { id: { tvdb: 20 }, title: 'A', status: 'watch_later', is_favorite: true, seasons: season },
        { id: {}, title: 'Été local', status: 'stopped', seasons: season },
        { id: { tvdb: 99 }, title: 'Panne', seasons: season },
        { id: {} },
      ],
      'tvtime-movies-1.json': [
        { id: { imdb: 'tt3' }, title: 'F', watched_at: T },
        { id: {}, title: 'Par titre', watched_at: T },
        { id: {}, title: 'Film local', year: 1980, watched_at: T },
      ],
    }, { works: { 'tmdb-tv-2': { id: 'tmdb-tv-2', status: 'en_cours' } } })
    expect(Object.keys(ops.add).sort()).toEqual(['ete-local', 'film-local', 'tmdb-movie-3', 'tmdb-movie-4', 'tmdb-tv-1'])
    expect(ops.add['tmdb-tv-1']).toMatchObject({ tmdbId: '1', title: 'Série FR', status: 'abandonne', year: 2010 })
    expect(ops.add['ete-local']).toMatchObject({ tmdbId: null, title: 'Été local', category: 'series', genre: 'Série', year: 0, status: 'abandonne' })
    expect(ops.add['ete-local'].sourceId).toBeUndefined()
    expect(ops.add['ete-local'].seasons[0].episodes.map((e) => e.title)).toEqual(['Pilote', 'Épisode 2'])
    expect(ops.add['film-local']).toMatchObject({ tmdbId: null, title: 'Film local', year: 1980, genre: 'Film', release: ts })
    expect(ops.set).toEqual({ 'tmdb-tv-2': { 'eps.1-1': ts, favorite: true } })
    expect(ops.extras.watchedDocs).toEqual({ 'tmdb-tv-1': { '1-1': ts }, 'ete-local': { '1-1': ts } })
    expect(ops.extras.main.favorites).toEqual({ 'tmdb-tv-1': true })
    expect(failed).toEqual(['Panne'])
    expect(status.at(-1)).toMatch(/2.*3.*3/)
  })
})
