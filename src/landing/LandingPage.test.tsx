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

vi.mock('../lib/sounds', () => sounds)
vi.mock('../lib/telemetry', () => ({
  trackWebEvent: vi.fn().mockResolvedValue(undefined),
}))

import { PIX_KEY, PIX_SUPPORT_HEADING } from '../lib/pixSupport'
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

describe('LandingPage', () => {
  it('offers and plays the new-topic confirmation alongside the other sounds', () => {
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

  it('presents the application as 100% free under MIT with voluntary Pix support and zero paid plans', () => {
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()
    act(() => { root.render(<LandingPage />) })

    expect(container.textContent).toContain('Licença MIT')
    expect(container.textContent).toContain('@servidor_ia_br')
    expect(container.textContent).toContain(PIX_SUPPORT_HEADING)
    expect(container.textContent).toContain(PIX_KEY)
    expect(container.querySelector('img[src="/pix-qrcode.png"]')).not.toBeNull()
    expect(container.textContent).not.toContain('R$ 19,90')
    expect(container.textContent).not.toContain('R$ 159,90')
    expect(container.textContent).not.toContain('Mercado Pago')
  })

  it('presents real study routines without invented testimonials', () => {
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
  })

  it('displays creator social contacts and ResumoSelect support email', () => {
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()
    act(() => { root.render(<LandingPage />) })

    const contactSection = container.querySelector('#contato')
    expect(contactSection).not.toBeNull()
    expect(contactSection?.textContent).toContain('@felipecabraw')
    expect(contactSection?.textContent).toContain('@servidor_ia_br')
    expect(contactSection?.textContent).toContain('felipecabraw@gmail.com')
    expect(contactSection?.querySelector('a[href="https://www.instagram.com/felipecabraw/"]')).not.toBeNull()
    expect(contactSection?.querySelector('a[href="https://x.com/felipecabraw"]')).not.toBeNull()
    expect(contactSection?.querySelector('a[href="https://www.instagram.com/servidor_ia_br/"]')).not.toBeNull()
    expect(contactSection?.querySelector('a[href^="mailto:felipecabraw@gmail.com"]')).not.toBeNull()
  })

  it('offers student login and signup links to Área do aluno', () => {
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()
    act(() => { root.render(<LandingPage />) })

    const headerLogin = container.querySelector('a[href="#/entrar"]')
    const heroSignup = container.querySelector('.rs-hero a[href="#/criar-conta"]')
    expect(headerLogin?.textContent).toContain('Área do aluno')
    expect(heroSignup?.textContent).toContain('Área do aluno')
  })

  it('presents the upcoming Freemium Pro section while guaranteeing summary creation stays free forever', () => {
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()
    act(() => { root.render(<LandingPage />) })

    const freemium = container.querySelector('#freemium')
    expect(freemium).not.toBeNull()
    expect(freemium?.textContent).toContain('100% gratuito e de código aberto para sempre')
    expect(freemium?.textContent).toContain('300+ estudantes ativos')
    expect(freemium?.textContent).toContain('Lançamento dos recursos pagos em breve')
    expect(freemium?.textContent).toContain('mensal ou anual por preço simbólico')
    expect(freemium?.textContent).toContain('de concurseiro para concurseiro')
    expect(freemium?.querySelectorAll('.rs-pro-card')).toHaveLength(6)
    expect(freemium?.querySelectorAll('.rs-pro-mockup')).toHaveLength(6)
  })

  it('toggles the mobile-first navigation drawer cleanly for smaller viewports', () => {
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()
    act(() => { root.render(<LandingPage />) })

    const toggle = container.querySelector<HTMLButtonElement>('.rs-mobile-toggle')
    const drawer = container.querySelector<HTMLDivElement>('#rs-mobile-menu')
    expect(toggle).not.toBeNull()
    expect(drawer).not.toBeNull()
    expect(toggle?.getAttribute('aria-expanded')).toBe('false')
    expect(drawer?.classList.contains('is-open')).toBe(false)

    act(() => { toggle?.click() })
    expect(toggle?.getAttribute('aria-expanded')).toBe('true')
    expect(drawer?.classList.contains('is-open')).toBe(true)
    expect(drawer?.textContent).toContain('Versão Pro')
    expect(drawer?.textContent).toContain('Baixar grátis para Windows')

    const proLink = drawer?.querySelector<HTMLAnchorElement>('a[href="#freemium"]')
    act(() => { proLink?.click() })
    expect(toggle?.getAttribute('aria-expanded')).toBe('false')
    expect(drawer?.classList.contains('is-open')).toBe(false)
  })
})
