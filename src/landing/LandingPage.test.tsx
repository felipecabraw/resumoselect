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
    expect(section?.querySelectorAll('.landing-testimonial-slide')).toHaveLength(6)
    expect(section?.textContent).toContain('Organização de leituras extensas')
    expect(section?.textContent).toContain('Revisão antes da prova')
    expect(section?.textContent).toContain('Doutrina, lei e observações')
    expect(section?.textContent).toContain('Revisão ativa com IA e Flashcards')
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

  it('presents the upcoming Freemium Pro section with real desktop screenshots and clear coming-soon highlight', () => {
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()
    act(() => { root.render(<LandingPage />) })

    expect(container.textContent).toContain('será lançada em breve')

    const freemium = container.querySelector('#freemium')
    expect(freemium).not.toBeNull()
    expect(freemium?.textContent).toContain('100% gratuito e de código aberto para sempre')
    expect(freemium?.textContent).toContain('300+ estudantes ativos')
    expect(freemium?.textContent).toContain('Lançamento em breve')
    expect(freemium?.textContent).toContain('mensal ou anual por preço simbólico')
    expect(freemium?.textContent?.toLowerCase()).toContain('de concurseiro para concurseiro')
    expect(container.textContent).not.toMatch(/Stripe/i)

    const tabs = [...(freemium?.querySelectorAll<HTMLButtonElement>('.rs-pro-tab') ?? [])]
    expect(tabs).toHaveLength(4)
    expect(freemium?.querySelector<HTMLImageElement>('.rs-pro-real-shot')?.getAttribute('src')).toBe(
      '/landing/pro-mentor-real.webp',
    )

    act(() => { tabs[1]?.click() })
    expect(freemium?.querySelector<HTMLImageElement>('.rs-pro-real-shot')?.getAttribute('src')).toBe(
      '/landing/pro-studio-real.webp',
    )

    act(() => { tabs[3]?.click() })
    expect(freemium?.querySelector<HTMLImageElement>('.rs-pro-real-shot')?.getAttribute('src')).toBe(
      '/landing/pro-flashcards-real.webp',
    )
  })

  it('separates the free MIT core from the closed-source paid Pro features without claiming charges yet', () => {
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()
    act(() => { root.render(<LandingPage />) })

    const free = container.querySelector('.rs-tier-card--free')
    const pro = container.querySelector('.rs-tier-card--pro')
    expect(free?.textContent).toContain('100% gratuito e open-source (Licença MIT)')
    expect(free?.textContent).toContain('OCR local')
    expect(pro?.textContent).toContain('Recursos Freemium Pro (código fechado, pagos)')
    expect(pro?.textContent).toContain('Pix')
    expect(pro?.textContent?.toLowerCase()).toContain('ainda não estamos cobrando')
    expect(container.textContent).not.toContain('Mercado Pago')
    expect(container.textContent).not.toMatch(/Stripe/i)
  })

  it('explains why the Freemium exists and lists recent news and work in progress', () => {
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()
    act(() => { root.render(<LandingPage />) })

    const why = container.querySelector('#por-que-freemium')
    expect(why?.textContent).toContain('Por que criamos o Freemium?')
    expect(why?.textContent).toContain('não foi suficiente')
    expect(why?.textContent).toContain('VPN e banco de dados')
    expect(container.textContent).toContain(
      'Gostou da aplicação? Desbloqueie os recursos Freemium por um valor simbólico e ajude nosso projeto a continuar crescendo!',
    )

    const news = container.querySelector('#novidades')
    expect(news?.textContent).toContain('Novidades e em desenvolvimento')
    expect(news?.querySelectorAll('.rs-news-card--done li')).toHaveLength(5)
    expect(news?.querySelectorAll('.rs-news-card--wip li')).toHaveLength(5)
    expect(news?.textContent).toContain('Gerador de Edital Verticalizado 100% sem IA')
    expect(news?.textContent).toContain('Lançamento oficial do Freemium Pro')
  })

  it('keeps Pix as a secondary voluntary contribution and the Pro CTA as primary', () => {
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()
    act(() => { root.render(<LandingPage />) })

    const manifesto = container.querySelector('.rs-freemium-manifesto-actions')
    const links = [...(manifesto?.querySelectorAll('a') ?? [])]
    expect(links[0]?.textContent).toContain('Criar conta gratuita')
    expect(links[1]?.textContent).toContain('Conhecer o Freemium Pro')
    expect(links[2]?.getAttribute('href')).toBe('#apoiar')
    expect(container.querySelector('#apoiar')?.textContent).toContain('contribuição voluntária')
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
