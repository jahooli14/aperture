import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { CreateMenuModal } from './CreateMenuModal'

describe('CreateMenuModal', () => {
  it('says what each choice is for anywhere else', () => {
    render(<CreateMenuModal isOpen onClose={vi.fn()} onAction={vi.fn()} />)
    expect(screen.getByText('What are you adding?')).toBeTruthy()
    expect(screen.getByText('Starts recording now')).toBeTruthy()
  })

  it('on a project page, says Say it and Write it are kept on that project, once each', () => {
    render(<CreateMenuModal isOpen onClose={vi.fn()} onAction={vi.fn()} projectTitle="Going Analogue" />)
    expect(screen.getAllByText('Kept on Going Analogue')).toHaveLength(2)
    // The rest are not about the project.
    expect(screen.getByText('Something you want to make')).toBeTruthy()
  })
})
