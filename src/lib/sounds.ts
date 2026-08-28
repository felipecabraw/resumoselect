let audioContext: AudioContext | null = null
let audioContextResume: Promise<void> | null = null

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

async function playNoiseBurst({
  duration,
  gain,
  filterFrequency,
}: {
  duration: number
  gain: number
  filterFrequency: number
}) {
  const context = await getRunningAudioContext()
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate)
  const data = buffer.getChannelData(0)

  for (let index = 0; index < data.length; index += 1) {
    data[index] = (Math.random() * 2 - 1) * (1 - index / data.length)
  }

  const source = context.createBufferSource()
  const filter = context.createBiquadFilter()
  const volume = context.createGain()

  filter.type = 'bandpass'
  filter.frequency.value = filterFrequency
  filter.Q.value = 1.2
  volume.gain.setValueAtTime(gain, context.currentTime)
  volume.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration)

  source.buffer = buffer
  source.connect(filter)
  filter.connect(volume)
  volume.connect(context.destination)
  source.start()
  source.addEventListener('ended', () => {
    source.disconnect()
    filter.disconnect()
    volume.disconnect()
  })
  await waitForPlaybackEnd(duration)
}

async function playTone(frequency: number, duration: number, gain: number, delay = 0) {
  const context = await getRunningAudioContext()
  const oscillator = context.createOscillator()
  const volume = context.createGain()
  const start = context.currentTime + delay

  oscillator.type = 'triangle'
  oscillator.frequency.setValueAtTime(frequency, start)
  volume.gain.setValueAtTime(gain, start)
  volume.gain.exponentialRampToValueAtTime(0.001, start + duration)

  oscillator.connect(volume)
  volume.connect(context.destination)
  oscillator.start(start)
  oscillator.stop(start + duration)
  oscillator.addEventListener('ended', () => {
    oscillator.disconnect()
    volume.disconnect()
  })
  await waitForPlaybackEnd(duration + delay)
}

export async function playTextCapturedSound() {
  await playNoiseBurst({ duration: 0.12, gain: 0.028, filterFrequency: 1600 })
  await playNoiseBurst({ duration: 0.08, gain: 0.018, filterFrequency: 2200 })
}

export async function playImageCapturedSound() {
  await Promise.all([
    playNoiseBurst({ duration: 0.045, gain: 0.055, filterFrequency: 2600 }),
    playTone(740, 0.045, 0.025, 0.035),
  ])
}

export async function playTopicCapturedSound() {
  await Promise.all([
    playTone(392, 0.07, 0.026),
    playTone(523, 0.07, 0.023, 0.08),
    playTone(659, 0.09, 0.021, 0.16),
  ])
}

export async function playUndoSound() {
  await Promise.all([
    playNoiseBurst({ duration: 0.075, gain: 0.035, filterFrequency: 620 }),
    playTone(480, 0.045, 0.026),
  ])
  await playTone(210, 0.08, 0.024)
}
