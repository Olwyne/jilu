import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SeasonList from './SeasonList'
import RewatchControl from './Rewatch'

const at = (d) => new Date(2026, 0, d, 12).getTime()

describe('RewatchControl', () => {
  it('liste les dates ; annuler seulement s’il y a de quoi', async () => {
    const onAdd = vi.fn(), onUndo = vi.fn()
    const props = { category: 'livres', keys: ['w'], firstDate: at(1), onAdd, onUndo }
    const { rerender } = render(<RewatchControl {...props} />)
    expect(screen.getByText(/First time: .*2026/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Undo last' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Read again today' }))
    expect(onAdd).toHaveBeenCalledTimes(1)
    rerender(<RewatchControl {...props} rewatch={{ w: [at(2), at(3)] }} />)
    expect(screen.getByText(/Again: .*2026.*, .*2026/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Undo last' }))
    expect(onUndo).toHaveBeenCalledTimes(1)
  })

  it('première fois sans date connue : rien d’inventé', () => {
    render(<RewatchControl category="series" keys={['1-1']} firstDate={true} />)
    expect(screen.queryByText(/First time/)).toBeNull()
  })
})

describe('SeasonList : revoir une saison', () => {
  const work = { id: 'w', category: 'series', seasons: [{ n: 1, episodes: [{ n: 1, air: 1 }, { n: 2, air: 2 }, { n: 3, air: Infinity }] }] }
  const show = (props) => render(<SeasonList work={work} onAddRewatch={vi.fn()} onUndoRewatch={vi.fn()} {...props} />)

  it('proposé quand tous les épisodes sortis sont vus, et pour eux seuls', async () => {
    const onAddRewatch = vi.fn()
    show({ watched: { 'w-1-1': 1, 'w-1-2': 1 }, onAddRewatch })
    await userEvent.click(screen.getByRole('button', { name: 'Watched again today' }))
    expect(onAddRewatch).toHaveBeenCalledWith('w', ['1-1', '1-2'])
  })

  it('pas proposé sur une saison en cours', () => {
    show({ watched: { 'w-1-1': 1 } })
    expect(screen.queryByRole('button', { name: 'Watched again today' })).toBeNull()
  })

  it('badge sur l’épisode revu ; sur la saison, seulement si tout est revu', () => {
    const watched = { 'w-1-1': 1, 'w-1-2': 1 }
    const { unmount } = show({ watched, rewatch: { '1-1': [5] } })
    expect(screen.getAllByText('2 times')).toHaveLength(1)
    unmount()
    show({ watched, rewatch: { '1-1': [5], '1-2': [5] } })
    expect(screen.getAllByText('2 times')).toHaveLength(3)
  })
})
