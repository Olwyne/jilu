import { describe, it, expect } from 'vitest'
import { buildRewind, defaultYear, rewindYears } from './rewind'

const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime()
const eps = (n) => Array.from({ length: n }, (_, i) => ({ n: i + 1 }))
const work = (id, category, extra = {}) => ({ id, category, status: 'en_cours', genre: 'Drame', seasons: [{ n: 1, episodes: eps(60) }], ...extra })
const film = (id, extra = {}) => work(id, 'films', { status: 'termine', seasons: null, ...extra })
const byId = (...list) => Object.fromEntries(list.map((w) => [w.id, w]))

describe('buildRewind', () => {
  it('compte ce qui est daté de l’année, et rien d’autre', () => {
    const works = byId(
      work('s', 'series', { genre: 'Drame / Crime' }), work('m', 'mangas'), work('z', 'musique'),
      film('f', { finishedAt: at(2026, 3, 2), genre: 'Action' }), film('vieux', { finishedAt: at(2025, 12, 31, 23, 59) }),
      work('l', 'livres', { status: 'termine', seasons: null, finishedAt: at(2026, 5, 1) }),
    )
    const watched = {
      's-1-1': at(2026, 1, 1, 0, 0), 's-1-2': at(2026, 3, 1), 's-1-3': at(2025, 12, 31, 23, 59), 's-1-4': true,
      'm-1-1': at(2026, 3, 1), 'z-1-1': at(2026, 3, 1), 'supprimee-1-1': at(2026, 3, 1),
    }
    const r = buildRewind({ works, watched, ratings: { 'w:s': 3, 'w:f': 5, 'w:vieux': 5 } }, 2026)
    expect(r).toMatchObject({ minutes: 45 * 2 + 4 + 120, episodes: 2, chapters: 1, tracks: 1, finished: { films: 1, livres: 1 }, recordMonth: 2, skipped: 0, empty: false })
    expect(r.months).toEqual([1, 0, 4, 0, 1, 0, 0, 0, 0, 0, 0, 0])
    expect(r.topWorks[0]).toEqual({ id: 's', count: 2 })
    expect(r.topRated).toEqual([{ id: 'f', rating: 5 }, { id: 's', rating: 3 }])
    expect(r.topGenres[0]).toBe('Drame')
  })

  it('plus longue série de jours, à cheval sur deux mois et sur un changement d’heure', () => {
    const works = byId(work('s', 'series'))
    const days = [[3, 28], [3, 29], [3, 30], [3, 31], [4, 1], [4, 3]]
    const watched = Object.fromEntries(days.map(([m, d], i) => [`s-1-${i + 1}`, at(2026, m, d, 23)]))
    expect(buildRewind({ works, watched }, 2026).bestStreak).toBe(5)
  })

  it('écarte plus de 24 h de contenu cochées dans la même minute, et l’annonce', () => {
    const t = at(2026, 6, 1)
    const works = byId(work('s', 'series', { status: 'termine', finishedAt: t }), work('ok', 'series'))
    const watched = Object.fromEntries(eps(40).map((e) => [`s-1-${e.n}`, t]))
    for (const e of eps(10)) watched[`ok-1-${e.n}`] = at(2026, 6, 2)
    const r = buildRewind({ works, watched }, 2026)
    expect(r).toMatchObject({ episodes: 10, skipped: 40, finished: {} })
  })

  it('série importée sans date de fin : dernier épisode vu', () => {
    const works = byId(work('s', 'series', { status: 'termine' }))
    const watched = { 's-1-1': at(2025, 12, 30), 's-1-2': at(2026, 1, 2) }
    expect(buildRewind({ works, watched }, 2026).finished).toEqual({ series: 1 })
    expect(buildRewind({ works, watched }, 2025).finished).toEqual({})
  })

  it('revisionnages : du temps et des épisodes, jamais une œuvre terminée de plus', () => {
    const works = byId(work('s', 'series', { status: 'termine', finishedAt: at(2025, 1, 2) }), film('f', { finishedAt: at(2025, 1, 3) }), film('retire', { status: 'a_voir' }))
    const watched = { 's-1-1': at(2025, 1, 2) }
    const rewatch = { s: { '1-1': [at(2026, 2, 1)], '1-9': [at(2026, 2, 1)] }, f: { w: [at(2026, 2, 2)] }, retire: { w: [at(2026, 2, 3)] } }
    const r = buildRewind({ works, watched, rewatch, ratings: { 'w:f': 5 } }, 2026)
    expect(r).toMatchObject({ minutes: 45 + 120, episodes: 1, finished: {}, bestStreak: 2, empty: false, topRated: [{ id: 'f', rating: 5 }] })
    expect(buildRewind({ works, watched, rewatch }, 2025)).toMatchObject({ minutes: 45 + 120, episodes: 1, finished: { series: 1, films: 1 } })
    expect(rewindYears({ works, watched, rewatch })).toEqual([2026, 2025])
  })

  it('année vide', () => {
    expect(buildRewind({ works: {}, watched: {} }, 2026)).toMatchObject({ empty: true, recordMonth: null, bestStreak: 0, minutes: 0 })
  })
})

describe('années', () => {
  it('liste les années datées, la plus récente d’abord', () => {
    const works = byId(work('s', 'series'), film('f', { finishedAt: at(2023, 1, 1) }))
    expect(rewindYears({ works, watched: { 's-1-1': at(2026, 1, 1), 's-1-2': true } })).toEqual([2026, 2023])
  })

  it('propose l’année en cours en décembre, sinon la précédente, sinon la plus récente', () => {
    expect(defaultYear([2026, 2025], new Date(2026, 11, 1))).toBe(2026)
    expect(defaultYear([2027, 2026], new Date(2027, 0, 5))).toBe(2026)
    expect(defaultYear([2027], new Date(2027, 5, 1))).toBe(2027)
    expect(defaultYear([])).toBeUndefined()
  })
})
