import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CalendarView from './CalendarView'

const now = Date.now()
const DAY = 86400000

describe('CalendarView', () => {
  it('shows the up-to-date message when nothing to catch up on', () => {
    const works = { w1: { id: 'w1', title: 'X', status: 'termine', seasons: null } }
    render(<CalendarView works={works} watched={{}} onOpenWork={() => {}} onMarkWatched={() => {}} />)
    expect(screen.getByText("You're all caught up!")).toBeInTheDocument()
  })

  it('lists an aired-unwatched episode under À rattraper', () => {
    const works = { w1: { id: 'w1', title: 'From', category: 'series', status: 'en_cours', seasons: [{ n: 1, episodes: [{ n: 1, title: 'Ep', air: now - DAY }] }] } }
    render(<CalendarView works={works} watched={{}} onOpenWork={() => {}} onMarkWatched={() => {}} />)
    expect(screen.getByText('From')).toBeInTheDocument()
  })

  it('shows released a_voir film in À rattraper', () => {
    const works = {
      w1: { id: 'w1', title: 'Dune', category: 'films', status: 'a_voir', release: now - DAY, seasons: null },
    }
    render(<CalendarView works={works} watched={{}} onOpenWork={() => {}} onMarkWatched={() => {}} />)
    expect(screen.getByText('Dune')).toBeInTheDocument()
  })

  it('shows unreleased a_voir film in À venir', async () => {
    const user = userEvent.setup()
    const works = {
      w1: { id: 'w1', title: 'Avatar 3', category: 'films', status: 'a_voir', release: now + 7 * DAY, seasons: null },
    }
    render(<CalendarView works={works} watched={{}} onOpenWork={() => {}} onMarkWatched={() => {}} />)
    await user.click(screen.getByText(/Upcoming/))
    expect(screen.getByText('Avatar 3')).toBeInTheDocument()
  })

  it('shows a_voir livre with future year in À venir', async () => {
    const user = userEvent.setup()
    const currentYear = new Date().getFullYear()
    const works = {
      w1: { id: 'w1', title: 'Future Book', category: 'livres', status: 'a_voir', year: currentYear + 1, release: null, seasons: null },
    }
    render(<CalendarView works={works} watched={{}} onOpenWork={() => {}} onMarkWatched={() => {}} />)
    await user.click(screen.getByText(/Upcoming/))
    expect(screen.getByText('Future Book')).toBeInTheDocument()
  })

  it('shows a_voir livre with current year in À venir', async () => {
    const user = userEvent.setup()
    const currentYear = new Date().getFullYear()
    const works = {
      w1: { id: 'w1', title: 'Current Year Book', category: 'livres', status: 'a_voir', year: currentYear, release: null, seasons: null },
    }
    render(<CalendarView works={works} watched={{}} onOpenWork={() => {}} onMarkWatched={() => {}} />)
    await user.click(screen.getByText(/Upcoming/))
    expect(screen.getByText('Current Year Book')).toBeInTheDocument()
  })

  it('shows category chips row', () => {
    render(<CalendarView works={{}} watched={{}} onOpenWork={() => {}} onMarkWatched={() => {}} />)
    expect(screen.getByText('All')).toBeInTheDocument()
    expect(screen.getByText('Films')).toBeInTheDocument()
    expect(screen.getByText('Books')).toBeInTheDocument()
  })

  it('lists an unheard track under the music filter, with the album name', async () => {
    const user = userEvent.setup()
    const works = { w1: { id: 'w1', title: 'Daft Punk', category: 'musique', status: 'en_cours', added: now - 2 * DAY, seasons: [{ n: 9, name: 'Heard', episodes: [{ n: 1, title: 'h', air: now - 200 * DAY }] }, { n: 302127, name: 'Discovery', episodes: [{ n: 1, title: 'One More Time', air: now - DAY }] }] } }
    render(<CalendarView works={works} watched={{ 'w1-9-1': 1 }} onOpenWork={() => {}} onMarkWatched={() => {}} />)
    await user.click(screen.getByText('Music'))
    expect(screen.getByText('Daft Punk')).toBeInTheDocument()
    expect(screen.getByText(/Discovery · Track 1/)).toBeInTheDocument()
  })

  it('lists only music released after the artist was added, whatever the status', async () => {
    const user = userEvent.setup()
    const works = { w1: { id: 'w1', title: 'BTS', category: 'musique', status: 'a_voir', added: now - 2 * DAY, seasons: [{ n: 9, name: 'Heard', episodes: [{ n: 1, title: 'h', air: now - 200 * DAY }] }, 
      { n: 10, name: 'Old', episodes: [{ n: 1, title: 'a', air: now - 90 * DAY }] },
      { n: 11, name: 'Fresh', episodes: [{ n: 1, title: 'b', air: now - DAY }] },
    ] } }
    render(<CalendarView works={works} watched={{ 'w1-9-1': 1 }} onOpenWork={() => {}} onMarkWatched={() => {}} />)
    await user.click(screen.getByText('Music'))
    expect(screen.getByText(/Fresh · Track 1/)).toBeInTheDocument()
    expect(screen.queryByText(/Old · /)).not.toBeInTheDocument()
  })

  it('keeps an album released just before the artist was added, and announces the next one', async () => {
    const user = userEvent.setup()
    const works = { w1: { id: 'w1', title: 'BTS', category: 'musique', status: 'a_voir', added: now, seasons: [{ n: 9, name: 'Heard', episodes: [{ n: 1, title: 'h', air: now - 200 * DAY }] }, 
      { n: 11, name: 'Just out', episodes: [{ n: 1, title: 'b', air: now - 10 * DAY }] },
      { n: 12, name: 'Announced', episodes: [{ n: 1, title: 'c', air: now + 10 * DAY }] },
    ] } }
    render(<CalendarView works={works} watched={{ 'w1-9-1': 1 }} onOpenWork={() => {}} onMarkWatched={() => {}} />)
    expect(screen.getByText(/Just out · Track 1/)).toBeInTheDocument()
    await user.click(screen.getByText(/Upcoming/))
    expect(screen.getByText(/Announced · Track 1/)).toBeInTheDocument()
  })

  it('offers a never-heard artist under To start, even without a recent release', async () => {
    const user = userEvent.setup()
    const works = { w1: { id: 'w1', title: 'BTS', category: 'musique', status: 'a_voir', added: now, seasons: [
      { n: 10, name: 'Old', episodes: [{ n: 1, title: 'a', air: now - 90 * DAY }] },
    ] } }
    const { rerender } = render(<CalendarView works={works} watched={{}} onOpenWork={() => {}} onMarkWatched={() => {}} />)
    await user.click(screen.getByText(/To start/))
    expect(screen.getByText(/Old · Track 1/)).toBeInTheDocument()
    rerender(<CalendarView works={works} watched={{ 'w1-10-1': 1 }} onOpenWork={() => {}} onMarkWatched={() => {}} />)
    expect(screen.queryByText(/Old · Track 1/)).not.toBeInTheDocument()
  })

  it('puts a never-heard artist under To start only, even with a new release', async () => {
    const user = userEvent.setup()
    const works = { w1: { id: 'w1', title: 'izna', category: 'musique', status: 'a_voir', added: now, seasons: [
      { n: 10, name: 'Fresh', episodes: [{ n: 1, title: 'a', air: now - DAY }] },
    ] } }
    render(<CalendarView works={works} watched={{}} onOpenWork={() => {}} onMarkWatched={() => {}} />)
    expect(screen.queryByText('izna')).not.toBeInTheDocument()
    await user.click(screen.getByText(/To start/))
    expect(screen.getByText('izna')).toBeInTheDocument()
  })
})
