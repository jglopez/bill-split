import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { Toast, TOAST_TIMEOUT_MS } from './Toast'

afterEach(() => {
  vi.useRealTimers()
})

describe('Toast', () => {
  it('shows the message in a status region', () => {
    render(<Toast message="This bill is already open." seq={1} onDone={vi.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent('This bill is already open.')
  })

  it('keeps an empty status region when there is no message', () => {
    render(<Toast message={null} seq={0} onDone={vi.fn()} />)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('hides itself after the timeout', () => {
    vi.useFakeTimers()
    const onDone = vi.fn()
    render(<Toast message="Hi" seq={1} onDone={onDone} />)
    act(() => vi.advanceTimersByTime(TOAST_TIMEOUT_MS - 1))
    expect(onDone).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('starts the timer over when shown again', () => {
    vi.useFakeTimers()
    const onDone = vi.fn()
    const { rerender } = render(<Toast message="Hi" seq={1} onDone={onDone} />)
    act(() => vi.advanceTimersByTime(TOAST_TIMEOUT_MS - 1))
    rerender(<Toast message="Hi" seq={2} onDone={onDone} />)
    act(() => vi.advanceTimersByTime(TOAST_TIMEOUT_MS - 1))
    expect(onDone).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('can be dismissed', () => {
    const onDone = vi.fn()
    render(<Toast message="Hi" seq={1} onDone={onDone} />)
    act(() => screen.getByRole('button', { name: 'Dismiss' }).click())
    expect(onDone).toHaveBeenCalledTimes(1)
  })
})
