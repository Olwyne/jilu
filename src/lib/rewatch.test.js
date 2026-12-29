import { describe, it, expect } from 'vitest'
import { rewatchMinutes, timesSeen } from './rewatch'

describe('timesSeen', () => {
  it('une saison n’est revue que si tous ses épisodes le sont', () => {
    const rewatch = { '1-1': [5, 6], '1-2': [5] }
    expect(timesSeen(rewatch, ['1-1'])).toBe(3)
    expect(timesSeen(rewatch, ['1-1', '1-2'])).toBe(2)
    expect(timesSeen(rewatch, ['1-1', '1-3'])).toBe(1)
    expect(timesSeen(undefined, ['w'])).toBe(1)
  })
})

describe('rewatchMinutes', () => {
  it('épisodes, film terminé ; ni livre, ni film à revoir, ni champ absent', () => {
    expect(rewatchMinutes({ category: 'series', seasons: [] }, { '1-1': [5, 6], '1-2': [5] })).toBe(135)
    expect(rewatchMinutes({ category: 'films', status: 'termine' }, { w: [5] })).toBe(120)
    expect(rewatchMinutes({ category: 'films', status: 'a_voir' }, { w: [5] })).toBe(0)
    expect(rewatchMinutes({ category: 'livres', status: 'termine' }, { w: [5] })).toBe(0)
    expect(rewatchMinutes({ category: 'series' }, undefined)).toBe(0)
  })
})
