let audioContext: AudioContext | null = null
let audioContextResume: Promise<void> | null = null

const GAP_SECONDS = 0.015
const FADE_IN_SECONDS = 0.006
const FADE_OUT_SECONDS = 0.012

type ToneStep = {
  frequency: number
  duration: number
  gain: number
}

// Keep these values aligned with src-tauri/src/audio_runtime.rs. The browser
// fallback and the landing preview must describe the same confirmation sounds
// as the persistent desktop mixer.
const TEXT_PROFILE: readonly ToneStep[] = [
  { frequency: 620, duration: 0.07, gain: 0.30 },
  { frequency: 920, duration: 0.06, gain: 0.24 },
]

const IMAGE_PROFILE: readonly ToneStep[] = [
  { frequency: 880, duration: 0.055, gain: 0.35 },
  { frequency: 1320, duration: 0.06, gain: 0.28 },
]

const TOPIC_PROFILE: readonly ToneStep[] = [
  { frequency: 392, duration: 0.07, gain: 0.29 },
  { frequency: 523, duration: 0.07, gain: 0.24 },
  { frequency: 659, duration: 0.09, gain: 0.20 },
]

const UNDO_PROFILE: readonly ToneStep[] = [
  { frequency: 520, duration: 0.04, gain: 0.27 },
  { frequency: 330, duration: 0.05, gain: 0.23 },
  { frequency: 180, duration: 0.075, gain: 0.19 },
]

async function getRunningAudioContext() {
  audioContext ??= new AudioContext()
  if (audioContext.state === 'suspended') {
    audioContextResume ??= audioContext.resume().finally(() => {
      audioContextResume = null
    })
    await audioContextResume
  }

  if (audioContext.state !== 'running') {
    throw new Error(`AudioContext ${audioContext.state}`)
  }

  return audioContext
}

function waitForPlaybackEnd(duration: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, Math.ceil(duration * 1000) + 20)
  })
}

async function playToneProfile(profile: readonly ToneStep[]) {
  const context = await getRunningAudioContext()
  const startedAt = context.currentTime
  let offset = 0

  for (const tone of profile) {
    const oscillator = context.createOscillator()
    const volume = context.createGain()
    const start = startedAt + offset
    const end = start + tone.duration
    const fadeOutStart = Math.max(start + FADE_IN_SECONDS, end - FADE_OUT_SECONDS)

    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(tone.frequency, start)
    volume.gain.setValueAtTime(0, start)
    volume.gain.linearRampToValueAtTime(tone.gain, start + FADE_IN_SECONDS)
    volume.gain.setValueAtTime(tone.gain, fadeOutStart)
    volume.gain.linearRampToValueAtTime(0, end)

    oscillator.connect(volume)
    volume.connect(context.destination)
    oscillator.start(start)
    oscillator.stop(end)
    oscillator.addEventListener('ended', () => {
      oscillator.disconnect()
      volume.disconnect()
    })
    offset += tone.duration + GAP_SECONDS
  }

  await waitForPlaybackEnd(offset)
}

export async function playTextCapturedSound() {
  await playToneProfile(TEXT_PROFILE)
}

export async function playImageCapturedSound() {
  await playToneProfile(IMAGE_PROFILE)
}

export async function playTopicCapturedSound() {
  await playToneProfile(TOPIC_PROFILE)
}

export async function playUndoSound() {
  await playToneProfile(UNDO_PROFILE)
}
