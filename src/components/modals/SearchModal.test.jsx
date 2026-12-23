import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SearchModal from './SearchModal'
import * as searchModule from '../../catalog/search'

describe('SearchModal', () => {
  it('debounces input and shows results from searchCatalog', async () => {
    vi.spyOn(searchModule, 'searchCatalog').mockResolvedValue([{ id: 'tmdb-tv-1', title: 'Shōgun', category: 'series', year: 2024 }])
    render(<SearchModal works={{}} onAdd={() => {}} onClose={() => {}} />)
    await userEvent.type(screen.getByPlaceholderText('Add a series, movie, anime…'), 'shogun')
    await waitFor(() => expect(screen.getByText('Shōgun')).toBeInTheDocument(), { timeout: 1000 })
  })

  it('clicking "+ Add" calls onAdd with the result', async () => {
    vi.spyOn(searchModule, 'searchCatalog').mockResolvedValue([{ id: 'tmdb-tv-1', title: 'Shōgun', category: 'series', year: 2024 }])
    const onAdd = vi.fn()
    render(<SearchModal works={{}} onAdd={onAdd} onClose={() => {}} />)
    await userEvent.type(screen.getByPlaceholderText('Add a series, movie, anime…'), 'shogun')
    await waitFor(() => screen.getByText('+ Add'))
    await userEvent.click(screen.getByText('+ Add'))
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ id: 'tmdb-tv-1' }))
  })

  it('says it is adding and ignores a second click until done', async () => {
    vi.spyOn(searchModule, 'searchCatalog').mockResolvedValue([{ id: 'deezer-1', title: 'BTS', category: 'musique' }])
    let done
    const onAdd = vi.fn(() => new Promise((r) => { done = r }))
    render(<SearchModal works={{}} onAdd={onAdd} onClose={() => {}} />)
    await userEvent.type(screen.getByPlaceholderText('Add a series, movie, anime…'), 'bts')
    await userEvent.click(await screen.findByText('+ Add'))
    await userEvent.click(screen.getByText('Adding…'))
    expect(onAdd).toHaveBeenCalledTimes(1)
    done()
    expect(await screen.findByText('+ Add')).toBeInTheDocument()
  })
})
