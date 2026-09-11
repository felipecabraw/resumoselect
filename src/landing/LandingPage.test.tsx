// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const sounds = vi.hoisted(() => ({
  playImageCapturedSound: vi.fn().mockResolvedValue(undefined),
  playTextCapturedSound: vi.fn().mockResolvedValue(undefined),
  playTopicCapturedSound: vi.fn().mockResolvedValue(undefined),
  playUndoSound: vi.fn().mockResolvedValue(undefined),
}))

const emblaApi = vi.hoisted(() => ({
  off: vi.fn(),
  on: vi.fn(),
  scrollNext: vi.fn(),
  scrollPrev: vi.fn(),
  scrollTo: vi.fn(),
  selectedScrollSnap: vi.fn(() => 0),
}))

vi.mock('../lib/sounds', () => sounds)
vi.mock('embla-carousel-react', () => ({
  default: () => [vi.fn(), emblaApi],
}))

import { LandingPage } from './LandingPage'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement | null = null
let unmount: (() => void) | null = null

afterEach(() => {
  if (unmount) act(unmount)
  container?.remove()
  container = null
  unmount = null
  vi.restoreAllMocks()
})

describe('LandingPage sound preview', () => {
  it('offers and plays the new-topic confirmation alongside the other sounds', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()
    act(() => { root.render(<LandingPage />) })

    const topicButton = [...(container.querySelectorAll('button') ?? [])]
      .find((button) => button.textContent?.includes('Abrir novo tópico'))
    expect(topicButton).not.toBeUndefined()
    expect(container.textContent).toContain('quatro confirmações sonoras curtas')
    const shortcuts = [...container.querySelectorAll('.landing-shortcut-row')]
      .map((row) => [...row.querySelectorAll('kbd')].map((key) => key.textContent).join('+'))
    expect(shortcuts).toEqual(['Alt+A', 'Alt+S', 'Alt+Q', 'Alt+Z'])

    act(() => { topicButton?.click() })
    expect(sounds.playTopicCapturedSound).toHaveBeenCalledOnce()
  })

  it('does not present the commercial checkout as homologation', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()
    act(() => { root.render(<LandingPage />) })

    expect(container.textContent).not.toContain('homologação do checkout')
    expect(container.textContent).toContain('Checkout disponível no aplicativo')
  })

  it('presents study routines without attributing invented stories to people', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()
    act(() => { root.render(<LandingPage />) })

    const section = container.querySelector('#depoimentos')
    expect(section?.textContent).toContain('Exemplos de uso por rotina de estudo')
    expect(section?.querySelectorAll('.landing-testimonial-slide')).toHaveLength(5)
    expect(section?.textContent).toContain('Organização de leituras extensas')
    expect(section?.textContent).toContain('Revisão antes da prova')
    expect(section?.textContent).toContain('Doutrina, lei e observações')
    expect(section?.textContent).toContain('Envie um relato real')
    expect(section?.querySelectorAll('.landing-testimonial-quote-mark')).toHaveLength(0)
    expect(section?.textContent).not.toContain('Salvador, BA')
    expect(section?.textContent).not.toContain('Perfil ilustrativo')
    expect(section?.textContent).not.toContain('Personagem fictício')
  })
})
