import { describe, it, expect, afterEach, vi } from 'vitest'
import { deezerSearch, deezerGetWork } from './deezer.js'
import { setHttp } from './http.js'

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })
const ARTIST = { id: 27, name: 'Daft Punk', picture_medium: 'https://cdn-images.dzcdn.net/a.jpg' }
// Ordre de Deezer : le plus récent d'abord
const ALBUMS = [
  { id: 40, title: 'Undated', record_type: 'ep' },
  { id: 30, title: 'Double', record_type: 'album', release_date: '2001-03-12' },
  { id: 20, title: 'Single', record_type: 'single', release_date: '1997-01-20' },
  { id: 10, title: 'Best of', record_type: 'compile', release_date: '2010-01-01' },
]
const TRACKS = { 30: [{ title: 'A', track_position: 1, disk_number: 1 }, { title: 'B', track_position: 1, disk_number: 2 }] }

function mock({ artist = json(ARTIST), albums = ALBUMS, tracksStatus = 200 } = {}) {
  setHttp(async (url) => {
    const path = new URL(url, 'http://x').searchParams.get('path')
    if (path === '/search/artist') return json({ data: [ARTIST] })
    if (path === '/artist/27') return artist
    if (path === '/artist/27/albums') return json({ data: albums })
    const id = /^\/album\/(\d+)\/tracks$/.exec(path)[1]
    return json({ data: TRACKS[id] || [{ title: 'T', track_position: 1 }] }, tracksStatus)
  })
}

afterEach(() => setHttp((...a) => globalThis.fetch(...a)))

describe('deezer', () => {
  it('maps artists to works', async () => {
    mock()
    expect((await deezerSearch('daft'))[0]).toMatchObject({ source: 'deezer', id: 'deezer-27', title: 'Daft Punk', category: 'musique', poster: ARTIST.picture_medium })
  })

  it('uses album ids as season numbers, oldest first, undated last, no compilation', async () => {
    mock()
    const w = await deezerGetWork('27')
    expect(w).toMatchObject({ source: 'deezer', id: 'deezer-27', category: 'musique' })
    expect(w.seasons.map((s) => s.n)).toEqual([20, 30, 40])
  })

  it('keeps track numbers unique across discs', async () => {
    mock()
    const w = await deezerGetWork('27')
    expect(w.seasons[1].episodes.map((e) => e.n)).toEqual([1, 2])
  })

  it('does not count an undated release as aired', async () => {
    mock()
    const s = (await deezerGetWork('27')).seasons[2]
    expect(s.release).toBeNull()
    expect(s.episodes[0].air).toBe(Infinity)
  })

  it('does not renumber seasons when a newer release appears', async () => {
    mock({ albums: [{ id: 5, title: 'New', record_type: 'album', release_date: '2025-01-01' }, ...ALBUMS] })
    expect((await deezerGetWork('27')).seasons.map((s) => s.n)).toEqual([20, 30, 5, 40])
  })

  it('returns null for an unknown artist', async () => {
    mock({ artist: json({ error: 'upstream error' }, 404) })
    expect(await deezerGetWork('27')).toBeNull()
  })

  it('fails rather than storing a partial discography', async () => {
    mock({ tracksStatus: 502 })
    await expect(deezerGetWork('27')).rejects.toThrow()
  })

  it('accepts an artist without any release', async () => {
    mock({ albums: [] })
    expect((await deezerGetWork('27')).seasons).toEqual([])
  })

  it('keeps pre-1970 releases checkable', async () => {
    mock({ albums: [{ id: 7, title: 'Old', record_type: 'album', release_date: '1968-01-01' }] })
    const s = (await deezerGetWork('27')).seasons[0]
    expect(s.release).toBeLessThan(0)
    expect(s.episodes[0].air).toBeGreaterThan(0)
  })

  it('stays ongoing so new releases are refreshed', async () => {
    mock()
    expect((await deezerGetWork('27')).ended).toBe(false)
  })

  it('retries when Deezer refuses once', async () => {
    mock({ albums: [] })
    const impl = vi.fn()
      .mockResolvedValueOnce(json({ error: 'upstream error' }, 502))
      .mockResolvedValue(json({ data: [ARTIST] }))
    setHttp(impl)
    expect(await deezerSearch('daft')).toHaveLength(1)
    // Les relances du test précédent peuvent encore arriver : on ne compte que la recherche
    expect(impl.mock.calls.filter(([url]) => url.includes('search'))).toHaveLength(2)
  })

  it('keeps an announced album that has no track yet', async () => {
    mock({ albums: [{ id: 99, title: 'Soon', record_type: 'album', release_date: '2999-01-01' }] })
    TRACKS[99] = []
    const [s] = (await deezerGetWork('27')).seasons
    expect(s.episodes).toEqual([{ n: 1, title: 'Soon', air: Date.parse('2999-01-01') }])
  })
})
