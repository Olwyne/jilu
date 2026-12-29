import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import StatsView from './StatsView'

describe('StatsView', () => {
  it('shows de visionnage label and per-category bars', () => {
    const now = Date.now()
    const works = {
      w1: { id: 'w1', title: 'Film X', category: 'films', status: 'termine', seasons: null, genre: 'Action', year: 2023 },
      w2: { id: 'w2', title: 'Série Y', category: 'series', status: 'en_cours', seasons: [{ n: 1, episodes: [{ n: 1, air: now - 86400000 }] }], genre: 'Drama', year: 2022 }
    }
    const watched = { 'w2-1-1': true }
    render(<StatsView works={works} watched={watched} ratings={{}} onOpenWork={() => {}} />, { wrapper: MemoryRouter })
    expect(screen.getByText('watch time')).toBeInTheDocument()
    expect(screen.getByText('Series')).toBeInTheDocument()
    expect(screen.getByText('Films')).toBeInTheDocument()
  })

  it('les revisionnages ajoutent des heures, pas des épisodes ni des films', () => {
    const works = {
      f: { id: 'f', title: 'F', category: 'films', status: 'termine', seasons: null },
      s: { id: 's', title: 'S', category: 'series', status: 'en_cours', seasons: [{ n: 1, episodes: [{ n: 1, air: 1 }] }] },
    }
    render(<StatsView works={works} watched={{ 's-1-1': 1 }} rewatch={{ f: { w: [2] }, s: { '1-1': [2, 3] } }} ratings={{}} onOpenWork={() => {}} />, { wrapper: MemoryRouter })
    expect(screen.getByText('6 hours 15 minutes')).toBeInTheDocument() // 2 × 120 + 3 × 45
    expect(screen.getByText('episodes seen').previousSibling).toHaveTextContent('1')
    expect(screen.getByText('movies seen').previousSibling).toHaveTextContent('1')
  })

  it('sans aucune note, « Les mieux notés » dit comment le remplir', () => {
    const works = { w1: { id: 'w1', title: 'Film X', category: 'films', status: 'termine', seasons: null, genre: 'Action', year: 2023 } }
    render(<StatsView works={works} watched={{}} ratings={{}} onOpenWork={() => {}} />, { wrapper: MemoryRouter })
    expect(screen.getByText('Rate a title from 1 to 5 stars and it shows up here.')).toBeInTheDocument()
  })
})
