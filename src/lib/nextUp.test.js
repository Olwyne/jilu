import { describe, it, expect } from 'vitest'
import { nextAiredUnwatched } from './nextUp'

const now = 1_000_000
const work = (id, status = 'en_cours') => ({
  id, status,
  seasons: [{ n: 1, episodes: [{ n: 1, air: 100 }, { n: 2, air: 200 }, { n: 3, air: now + 500 }] }],
})

describe('nextAiredUnwatched', () => {
  it('returns the first aired episode that is not watched, with the count left', () => {
    const w = work('a')
    expect(nextAiredUnwatched(w, {}, now)).toMatchObject({ s: { n: 1 }, e: { n: 1 }, remaining: 2 })
    expect(nextAiredUnwatched(w, { 'a-1-1': 1 }, now)).toMatchObject({ e: { n: 2 }, remaining: 1 })
  })
  it('ignores unaired episodes and returns null when caught up', () => {
    expect(nextAiredUnwatched(work('a'), { 'a-1-1': 1, 'a-1-2': 1 }, now)).toBeNull()
  })
})
