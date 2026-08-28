// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

class FakeAudioParam {
  setValueAtTime = vi.fn()
  exponentialRampToValueAtTime = vi.fn()
}

class FakeOscillator {
  type = ''
  frequency = new FakeAudioParam()
  connect = vi.fn()
  start = vi.fn()
  stop = vi.fn()
  addEventListener = vi.fn()
  disconnect = vi.fn()
}

class FakeGain {
  gain = new FakeAudioParam()
  connect = vi.fn()
  disconnect = vi.fn()
}

class FakeAudioContext {
  state = 'running' as const
  currentTime = 0
  sampleRate = 44_100
  oscillators: FakeOscillator[] = []

  createOscillator() {
    const oscillator = new FakeOscillator()
    this.oscillators.push(oscillator)
    return oscillator
  }

  createGain() {
    return new FakeGain()
  }
}

describe('topic capture sound', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('plays a distinct ascending three-tone confirmation', async () => {
    vi.useFakeTimers()
    const context = new FakeAudioContext()
    vi.stubGlobal('AudioContext', function FakeAudioContextConstructor() {
      return context
    } as unknown as typeof AudioContext)

    const sounds = (await import('./sounds')) as Record<string, unknown>
    const playTopicCapturedSound = sounds.playTopicCapturedSound as (() => Promise<void>) | undefined

    expect(typeof playTopicCapturedSound).toBe('function')
    if (!playTopicCapturedSound) return

    const playback = playTopicCapturedSound()
    await vi.runAllTimersAsync()
    await playback

    const frequencies = context.oscillators.map((oscillator) => oscillator.frequency.setValueAtTime.mock.calls[0]?.[0])
    expect(frequencies).toEqual([392, 523, 659])
  })
})
