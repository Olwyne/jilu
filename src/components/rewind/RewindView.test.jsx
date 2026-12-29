import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import RewindView from './RewindView'
import { shareImage } from './rewindImage'

const at = (y, m, d) => new Date(y, m - 1, d, 12).getTime()
const works = {
  s: { id: 's', title: 'Dark', category: 'series', status: 'en_cours', genre: 'Drama', seasons: [{ n: 1, episodes: [{ n: 1 }, { n: 2 }, { n: 3 }] }] },
  l: { id: 'l', title: 'Dune', category: 'livres', status: 'termine', seasons: null, finishedAt: at(2024, 5, 1) },
}
const watched = { 's-1-1': at(2025, 1, 1), 's-1-2': at(2025, 1, 2), 's-1-3': at(2025, 3, 1) }
const show = (props) => render(<RewindView works={works} watched={watched} ratings={{ 'w:s': 4 }} loadCatalog={async () => {}} {...props} />, { wrapper: MemoryRouter })

describe('RewindView', () => {
  it('aucun chiffre avant la fin du chargement', async () => {
    let done
    show({ loadCatalog: () => new Promise((r) => { done = r }) })
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.queryByText('episodes watched')).toBeNull()
    done()
    expect(await screen.findByText('episodes watched')).toBeInTheDocument()
  })

  it('chargement raté : message, puis nouvel essai', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    show({ loadCatalog: vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue() })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('episodes watched')).toBeInTheDocument()
  })

  it('changer d’année change le bilan ; une année sans heures reste lisible', async () => {
    show()
    await userEvent.click(await screen.findByRole('button', { name: /year/i }))
    await userEvent.click(screen.getByRole('option', { name: '2024' }))
    expect(screen.getByText('book read')).toBeInTheDocument()
    expect(screen.queryByText('episodes watched')).toBeNull()
  })

  it('bibliothèque sans date : explication', async () => {
    show({ works: {}, watched: {} })
    expect(await screen.findByText(/No dated activity yet/)).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('shareImage', () => {
  afterEach(() => { delete navigator.canShare; delete navigator.share })

  it('partage annulé : silencieux ; partage refusé : erreur', async () => {
    navigator.canShare = () => true
    navigator.share = vi.fn().mockRejectedValueOnce(new DOMException('', 'AbortError')).mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
    await expect(shareImage(new Blob(), 'a.png')).resolves.toBeUndefined()
    await expect(shareImage(new Blob(), 'a.png')).rejects.toThrow()
  })
})
