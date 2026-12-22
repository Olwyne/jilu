import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ProfileView from './ProfileView'

describe('ProfileView', () => {
  it('names the album, not its id, in recent activity', () => {
    const data = {
      works: { 'deezer-27': { id: 'deezer-27', title: 'Daft Punk', category: 'musique', status: 'en_cours', seasons: [{ n: 302127, name: 'Discovery', episodes: [{ n: 4, title: 'T', air: 1 }] }] } },
      watched: { 'deezer-27-302127-4': Date.now() }, ratings: {}, favorites: {}, feed: [], profile: {}, settings: {},
    }
    render(<MemoryRouter><ProfileView data={data} readOnly onOpenWork={() => {}} /></MemoryRouter>)
    expect(screen.getByText('Discovery · Track 4')).toBeInTheDocument()
  })
})
