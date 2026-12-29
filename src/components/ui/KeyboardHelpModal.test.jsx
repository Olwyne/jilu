import { it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import KeyboardHelpModal from './KeyboardHelpModal'

it('Échap ferme l’aide sans déclencher le retour de page', async () => {
  const onClose = vi.fn()
  const onWindowKey = vi.fn()
  window.addEventListener('keydown', onWindowKey)
  render(<KeyboardHelpModal onClose={onClose} />)
  await userEvent.keyboard('{Escape}')
  window.removeEventListener('keydown', onWindowKey)
  expect(onClose).toHaveBeenCalledTimes(1)
  expect(onWindowKey).not.toHaveBeenCalled()
})
