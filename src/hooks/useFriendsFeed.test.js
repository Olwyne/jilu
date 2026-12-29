import { describe, it, expect } from 'vitest'
import { friendItem } from './useFriendsFeed'

describe('friendItem : contenu d’un autre compte', () => {
  it('une note hors bornes ou un champ du mauvais type ne peut pas faire planter l’affichage', () => {
    expect(friendItem({ id: 'w', rating: 99, note: { x: 1 }, ts: 'hier', extra: 1 }, 'review', 'u', 'bob')).toEqual({
      _type: 'review', _uid: 'u', _handle: 'bob', id: 'w', workId: '', text: '', note: '', sNum: null, eNum: null, ts: 0, rating: 5,
    })
    expect(friendItem({ rating: -2 }, 'review', 'u', 'bob').rating).toBe(0)
  })
})
