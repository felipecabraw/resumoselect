// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

class FakeAudioParam {
  setValueAtTime = vi.fn()
  linearRampToValueAtTime = vi.fn()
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
  gains: FakeGain[] = []

  createOscillator() {
    const oscillator = new FakeOscillator()
    this.oscillators.push(oscillator)
    return oscillator
  }

  createGain() {
    const gain = new FakeGain()
    this.gains.push(gain)
    return gain
  }
}

describe('capture sounds', () => {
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

  it('mirrors the desktop tone profiles for every web confirmation', async () => {
    vi.useFakeTimers()
    const context = new FakeAudioContext()
    vi.stubGlobal('AudioContext', function FakeAudioContextConstructor() {
      return context
    } as unknown as typeof AudioContext)

    vi.resetModules()
    const sounds = (await import('./sounds')) as Record<string, unknown>
    const playbacks = [
      sounds.playTextCapturedSound as () => Promise<void>,
      sounds.playImageCapturedSound as () => Promise<void>,
      sounds.playTopicCapturedSound as () => Promise<void>,
      sounds.playUndoSound as () => Promise<void>,
    ].map((play) => play())

    await vi.runAllTimersAsync()
    await Promise.all(playbacks)

    expect(context.oscillators.map((oscillator) => oscillator.frequency.setValueAtTime.mock.calls[0]?.[0]))
      .toEqual([620, 920, 880, 1320, 392, 523, 659, 520, 330, 180])
    expect(context.oscillators.every((oscillator) => oscillator.type === 'sine')).toBe(true)
    expect(context.oscillators.map((oscillator) => Number(oscillator.stop.mock.calls[0]?.[0]?.toFixed(3))))
      .toEqual([0.07, 0.145, 0.055, 0.13, 0.07, 0.155, 0.26, 0.04, 0.105, 0.195])
    expect(context.gains.map((gain) => gain.gain.setValueAtTime.mock.calls[1]?.[0]))
      .toEqual([0.30, 0.24, 0.35, 0.28, 0.29, 0.24, 0.20, 0.27, 0.23, 0.19])
  })
})
