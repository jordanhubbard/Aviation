import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import LoadingSpinner from './LoadingSpinner'

it('renders the progress indicator with the supplied loading message', () => {
  render(<LoadingSpinner message="Loading flight logs" />)

  expect(screen.getByRole('progressbar')).toBeInTheDocument()
  expect(screen.getByText('Loading flight logs')).toBeVisible()
})
