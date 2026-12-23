import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import ListenLinks from './ListenLinks'

const href = (name) => screen.getByRole('link', { name }).getAttribute('href')

describe('ListenLinks', () => {
  const work = { title: 'Daft Punk', sourceId: '27' }

  it('links the artist page on Deezer and searches elsewhere', () => {
    render(<ListenLinks work={work} />)
    expect(href(/Deezer/)).toBe('https://www.deezer.com/artist/27')
    expect(href(/YouTube Music/)).toBe('https://music.youtube.com/search?q=Daft%20Punk')
    expect(href(/^YouTube —/)).toBe('https://www.youtube.com/results?search_query=Daft%20Punk')
    expect(href(/Spotify/)).toBe('https://open.spotify.com/search/Daft%20Punk')
  })

  it('links an album directly on Deezer, and searches a track by name', () => {
    const { unmount } = render(<ListenLinks work={work} album={{ n: 302127, name: 'Discovery' }} />)
    expect(href(/Deezer/)).toBe('https://www.deezer.com/album/302127')
    unmount()
    render(<ListenLinks work={work} track="One More Time" />)
    expect(href(/Deezer/)).toBe('https://www.deezer.com/search/Daft%20Punk%20One%20More%20Time')
  })
})
