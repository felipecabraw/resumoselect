import {
  ArrowRight,
  ArrowSquareOut,
  Check,
  CloudCheck,
  Copy,
  Crop,
  DownloadSimple,
  EnvelopeSimple,
  FileArrowDown,
  FolderSimple,
  GithubLogo,
  Heart,
  InstagramLogo,
  Keyboard,
  List,
  PlayCircle,
  Scan,
  ShareNetwork,
  Sparkle,
  SpeakerHigh,
  UserCircle,
  X,
  XLogo,
} from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import '@fontsource-variable/geist'

import {
  AUTHOR_HANDLE,
  PIX_COPY_PASTE,
  PIX_KEY,
  PIX_QR_SRC,
  PIX_SUPPORT_HEADING,
} from '../lib/pixSupport'
import {
  playImageCapturedSound,
  playTextCapturedSound,
  playTopicCapturedSound,
  playUndoSound,
} from '../lib/sounds'
import {
  CREATOR_CONTACTS,
  SUPPORT_EMAIL,
  SUPPORT_MAILTO_URL,
  SUPPORT_TICKET_URL,
  type ContactChannel,
} from '../lib/supportContacts'
import { trackWebEvent } from '../lib/telemetry'
import { FreemiumSection } from './FreemiumSection'
import './landing.css'

const DOWNLOAD_URL = 'https://github.com/felipecabraw/resumoselect/releases/latest'
const REPO_URL = 'https://github.com/felipecabraw/resumoselect'

const navigation = [
  { label: 'Como funciona', href: '#como-funciona' },
  { label: 'Recursos', href: '#recursos' },
  { label: 'Versão Pro', href: '#freemium' },
  { label: 'Novidades', href: '#novidades' },
  { label: 'Apoiar', href: '#apoiar' },
  { label: 'Perguntas', href: '#perguntas' },
  { label: 'Contato', href: '#contato' },
]

const workflowSteps = [
  {
    number: '01',
    tone: 'emerald',
    title: 'Estude no seu material',
    body: 'Abra PDFs, apostilas, lei seca ou videoaulas. O ResumoSelect acompanha em segundo plano.',
  },
  {
    number: '02',
    tone: 'blue',
    title: 'Capture por atalho global',
    body: 'Alt + A leva texto, Alt + S recorta telas e Alt + Q cria tópicos sem trocar de janela.',
  },
  {
    number: '03',
    tone: 'amber',
    title: 'Revise e exporte pronto',
    body: 'Organize por matéria, sincronize se quiser e exporte limpo em Word (DOCX) ou PDF.',
  },
] as const

const capabilities = [
  {
    tone: 'emerald',
    icon: Keyboard,
    title: 'Captura de texto por atalho',
    description: 'Envie trechos direto para o resumo já sem quebras de linha nem hifens de PDF.',
  },
  {
    tone: 'blue',
    icon: Crop,
    title: 'Recorte e edição de imagens',
    description: 'Capture quadros e slides, recorte, gire e adicione legendas no próprio documento.',
  },
  {
    tone: 'amber',
    icon: Scan,
    title: 'OCR local em português',
    description: 'Converta imagens em texto editável offline, sem enviar seus arquivos para terceiros.',
  },
  {
    tone: 'violet',
    icon: FolderSimple,
    title: 'Biblioteca por matéria',
    description: 'Pastas por disciplina, busca sem acentos, ações em lote, histórico e lixeira.',
  },
  {
    tone: 'cyan',
    icon: CloudCheck,
    title: 'Offline ou nuvem opcional',
    description: 'Salvo em SQLite local por padrão, com sincronização gratuita quando você quiser.',
  },
  {
    tone: 'rose',
    icon: FileArrowDown,
    title: 'Exportação Word, PDF e portátil',
    description: 'Exporte em DOCX, PDF pesquisável ou .resumoselect e importe arquivos DOCX.',
  },
] as const

const studyRoutines = [
  {
    tone: 'emerald',
    title: 'Organização de leituras extensas',
    body: 'Transforme PDFs longos em tópicos limpos por atalho, sem alternar janelas.',
  },
  {
    tone: 'blue',
    title: 'Revisão antes da prova',
    body: 'Encontre conceitos, artigos e quadros capturados em segundos pela busca sem acentos.',
  },
  {
    tone: 'amber',
    title: 'Doutrina, lei e observações',
    body: 'Junte lei seca, esquemas em imagem e notas próprias no mesmo resumo contínuo.',
  },
  {
    tone: 'violet',
    title: 'Estudo em dois computadores',
    body: 'Continue no notebook pela nuvem gratuita ou leve o arquivo portátil .resumoselect.',
  },
  {
    tone: 'rose',
    title: 'Material pronto para imprimir',
    body: 'Exporte em DOCX editável ou PDF paginado para revisar no tablet e imprimir.',
  },
  {
    tone: 'cyan',
    title: 'Revisão ativa com IA e Flashcards',
    body: 'Consulte seus próprios resumos com tutor de IA, receba diagnóstico semanal e revise em flashcards Anki (Pro em breve).',
  },
] as const

const faqs = [
  {
    question: 'O ResumoSelect é realmente gratuito?',
    answer:
      'Sim. O núcleo de resumos (capturar, organizar, OCR local e exportar) é 100% gratuito, ilimitado e open-source sob Licença MIT para sempre. Os módulos extras do Freemium Pro são opcionais e serão pagos por assinatura simbólica quando lançados.',
  },
  {
    question: 'Quando lança o Freemium Pro? Já estão cobrando?',
    answer:
      'O Freemium Pro será lançado em breve, com planos mensal e anual por valor simbólico (cartão ou Pix). Ainda não estamos cobrando nada. Avisaremos na Área do aluno e no aplicativo assim que liberar.',
  },
  {
    question: 'Preciso criar conta para usar?',
    answer:
      'Não. Captura, edição, OCR local, pastas e exportação funcionam 100% offline sem conta. O login é opcional para sincronizar entre computadores ou acompanhar o lançamento Pro.',
  },
  {
    question: 'Para que servem os sons de captura?',
    answer:
      'São quatro confirmações sonoras curtas que avisam que o texto, a imagem ou o tópico entrou no resumo sem você precisar sair do PDF ou da aula.',
  },
  {
    question: 'Meus resumos ficam no meu computador?',
    answer:
      'Sim. Tudo fica salvo localmente em SQLite. Se você ativar a sincronização opcional, seus dados ficam isolados na sua conta.',
  },
  {
    question: 'Em quais sistemas funciona?',
    answer: 'Windows 10 e Windows 11 (64 bits).',
  },
]

const soundShortcuts = [
  {
    label: 'Capturar texto',
    keys: ['Alt', 'A'],
    hint: 'Envia o trecho selecionado para o resumo.',
    play: playTextCapturedSound,
  },
  {
    label: 'Capturar imagem',
    keys: ['Alt', 'S'],
    hint: 'Recorta uma área da tela para o resumo.',
    play: playImageCapturedSound,
  },
  {
    label: 'Abrir novo tópico',
    keys: ['Alt', 'Q'],
    hint: 'Cria um novo tópico de organização.',
    play: playTopicCapturedSound,
  },
  {
    label: 'Desfazer captura',
    keys: ['Alt', 'Z'],
    hint: 'Remove o último item capturado.',
    play: playUndoSound,
  },
]

const previewTabs = [
  {
    id: 'constitucional',
    tone: 'emerald',
    label: 'Direito Constitucional',
    src: '/landing/resumoselect-constitucional.webp',
    alt: 'Tela do ResumoSelect com resumo de Direito Constitucional organizado em tópicos',
  },
  {
    id: 'civil',
    tone: 'blue',
    label: 'Direito Civil',
    src: '/landing/resumoselect-direito-civil.webp',
    alt: 'Tela do ResumoSelect com resumo de Direito Civil e formatação',
  },
  {
    id: 'penal',
    tone: 'violet',
    label: 'Direito Penal',
    src: '/landing/resumoselect-penal.webp',
    alt: 'Tela do ResumoSelect com resumo de Direito Penal e capturas',
  },
] as const

export function LandingPage() {
  const landingRef = useRef<HTMLDivElement | null>(null)
  const [activePreview, setActivePreview] = useState<(typeof previewTabs)[number]>(previewTabs[0])
  const [playingSound, setPlayingSound] = useState<string | null>(null)
  const [copiedKind, setCopiedKind] = useState<'key' | 'brcode' | 'share' | null>(null)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [isScrolled, setIsScrolled] = useState(false)

  useEffect(() => {
    if (window.location.hash === '#aula') document.getElementById('aula')?.scrollIntoView()
    void trackWebEvent('web_page_view', { path: window.location.pathname || '/' })
  }, [])

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!mobileMenuOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mobileMenuOpen])

  useEffect(() => {
    const root = landingRef.current
    if (!root || typeof IntersectionObserver === 'undefined') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

    const targets = [...root.querySelectorAll<HTMLElement>('[data-reveal]')]
    if (!targets.length) return

    root.classList.add('rs-reveal-ready')
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entry.target.classList.add('is-visible')
          observer.unobserve(entry.target)
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -32px 0px' },
    )

    for (const target of targets) {
      const rect = target.getBoundingClientRect()
      if (rect.top < window.innerHeight * 0.95) {
        target.classList.add('is-visible')
      } else {
        observer.observe(target)
      }
    }

    return () => {
      observer.disconnect()
      root.classList.remove('rs-reveal-ready')
    }
  }, [])

  const handlePlaySound = (label: string, play: () => Promise<void>) => {
    setPlayingSound(label)
    void play().finally(() => {
      window.setTimeout(() => {
        setPlayingSound((current) => (current === label ? null : current))
      }, 450)
    })
  }

  const handleCopyPix = async (value: string, kind: 'key' | 'brcode') => {
    try {
      await navigator.clipboard?.writeText(value)
      setCopiedKind(kind)
      void trackWebEvent(kind === 'key' ? 'web_pix_key_copy' : 'web_pix_brcode_copy')
      window.setTimeout(() => {
        setCopiedKind((current) => (current === kind ? null : current))
      }, 2500)
    } catch {
      setCopiedKind(null)
    }
  }

  const handleShareSite = async () => {
    const shareUrl = 'https://resumoselect.vercel.app/'
    const sharePayload = {
      title: 'ResumoSelect — Do PDF ao seu resumo no Windows',
      text: 'Selecione trechos com Alt + A, organize por tópicos sem sair da leitura e exporte em Word ou PDF. Gratuito para Windows.',
      url: shareUrl,
    }
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share(sharePayload)
        return
      }
      await navigator.clipboard?.writeText(shareUrl)
      setCopiedKind('share')
      window.setTimeout(() => {
        setCopiedKind((current) => (current === 'share' ? null : current))
      }, 2500)
    } catch {
      // User cancelled native share sheet or clipboard unavailable
    }
  }

  return (
    <div className="rs-landing" ref={landingRef}>
      <div className="rs-top-announcement">
        <div className="rs-container rs-top-announcement-inner">
          <span className="rs-announcement-tag">
            <Sparkle aria-hidden="true" size={13} weight="fill" />
            Em breve
          </span>
          <span>
            A versão <strong>Freemium Pro</strong> (Mentor, Estúdio PDF/Word, Extrator de Grifos e
            Flashcards Anki) será lançada em breve. Resumos seguem 100% grátis.
          </span>
          <a href="#freemium">
            Ver prévia real
            <ArrowRight aria-hidden="true" size={13} weight="bold" />
          </a>
        </div>
      </div>

      <header className={`rs-header ${isScrolled ? 'is-scrolled' : ''} ${mobileMenuOpen ? 'is-menu-open' : ''}`}>
        <div className="rs-container rs-header-inner">
          <a className="rs-brand" href="#topo" onClick={() => setMobileMenuOpen(false)}>
            <img src="/app-icon.png" alt="" width={28} height={28} />
            <span>ResumoSelect</span>
          </a>

          <nav className="rs-nav" aria-label="Navegação principal">
            {navigation.map((item) => (
              <a key={item.href} href={item.href}>
                {item.label}
              </a>
            ))}
          </nav>

          <div className="rs-header-actions">
            <a className="rs-link-subtle rs-header-github" href={REPO_URL} target="_blank" rel="noreferrer">
              <GithubLogo aria-hidden="true" size={16} />
              GitHub
            </a>
            <a
              className="rs-btn-secondary rs-btn-student"
              href="#/entrar"
              onClick={() => setMobileMenuOpen(false)}
            >
              <UserCircle aria-hidden="true" size={17} weight="duotone" />
              <span>Área do aluno</span>
            </a>
            <a
              className="rs-btn-primary rs-header-download"
              href={DOWNLOAD_URL}
              target="_blank"
              rel="noreferrer"
              onClick={() => { void trackWebEvent('web_download_click', { placement: 'header' }) }}
            >
              <DownloadSimple aria-hidden="true" size={16} weight="bold" />
              Baixar grátis
            </a>
            <button
              type="button"
              className="rs-mobile-toggle"
              aria-label={mobileMenuOpen ? 'Fechar menu de navegação' : 'Abrir menu de navegação'}
              aria-expanded={mobileMenuOpen}
              aria-controls="rs-mobile-menu"
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              {mobileMenuOpen ? (
                <X aria-hidden="true" size={20} weight="bold" />
              ) : (
                <List aria-hidden="true" size={20} weight="bold" />
              )}
            </button>
          </div>
        </div>

        <div
          id="rs-mobile-menu"
          className={`rs-mobile-drawer ${mobileMenuOpen ? 'is-open' : ''}`}
          aria-hidden={!mobileMenuOpen}
        >
          <div className="rs-container rs-mobile-drawer-inner">
            <nav className="rs-mobile-nav" aria-label="Navegação mobile">
              {navigation.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  tabIndex={mobileMenuOpen ? 0 : -1}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <span>{item.label}</span>
                  <ArrowRight aria-hidden="true" size={15} />
                </a>
              ))}
            </nav>
            <div className="rs-mobile-drawer-actions">
              <a
                className="rs-btn-primary rs-btn-lg"
                href={DOWNLOAD_URL}
                target="_blank"
                rel="noreferrer"
                tabIndex={mobileMenuOpen ? 0 : -1}
                onClick={() => {
                  setMobileMenuOpen(false)
                  void trackWebEvent('web_download_click', { placement: 'mobile_menu' })
                }}
              >
                <DownloadSimple aria-hidden="true" size={17} weight="bold" />
                Baixar grátis para Windows
              </a>
              <div className="rs-mobile-drawer-row">
                <a
                  className="rs-btn-secondary"
                  href="#/criar-conta"
                  tabIndex={mobileMenuOpen ? 0 : -1}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <UserCircle aria-hidden="true" size={16} weight="duotone" />
                  Criar conta
                </a>
                <a
                  className="rs-btn-secondary"
                  href={REPO_URL}
                  target="_blank"
                  rel="noreferrer"
                  tabIndex={mobileMenuOpen ? 0 : -1}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <GithubLogo aria-hidden="true" size={16} />
                  GitHub (MIT)
                </a>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main id="topo">
        <section className="rs-hero">
          <div className="rs-container rs-hero-grid">
            <div className="rs-hero-copy">
              <div className="rs-hero-pills">
                <span className="rs-hero-badge rs-hero-badge--mit">
                  Gratuito · Windows · Licença MIT
                </span>
                <a className="rs-hero-badge rs-hero-badge--soon" href="#freemium">
                  <Sparkle aria-hidden="true" size={13} weight="fill" />
                  Freemium Pro em breve
                </a>
              </div>

              <h1>
                Resuma enquanto lê, <span>sem sair do PDF ou da aula.</span>
              </h1>

              <p className="rs-hero-lead">
                Capture trechos com <kbd>Alt + A</kbd>, recorte quadros da tela e exporte em Word
                ou PDF. Offline no computador, com nuvem gratuita quando quiser.
              </p>

              <div className="rs-hero-cta">
                <a
                  className="rs-btn-primary rs-btn-lg"
                  href={DOWNLOAD_URL}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => { void trackWebEvent('web_download_click', { placement: 'hero' }) }}
                >
                  <DownloadSimple aria-hidden="true" size={18} weight="bold" />
                  Baixar grátis para Windows
                  <ArrowRight aria-hidden="true" size={16} />
                </a>
                <a className="rs-btn-pro rs-btn-lg" href="#freemium">
                  <Sparkle aria-hidden="true" size={16} weight="fill" />
                  Ver prévia do Pro
                </a>
              </div>

              <div className="rs-hero-secondary-row">
                <a className="rs-hero-mini-link" href="#aula">
                  <PlayCircle aria-hidden="true" size={18} weight="fill" />
                  Aula rápida (6 min)
                </a>
                <span aria-hidden="true">·</span>
                <a className="rs-hero-student-link" href="#/criar-conta">
                  Criar conta na Área do aluno
                </a>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  className="rs-hero-share-btn"
                  onClick={() => { void handleShareSite() }}
                  aria-label="Compartilhar o link do ResumoSelect"
                >
                  {copiedKind === 'share' ? (
                    <>
                      <Check aria-hidden="true" size={15} weight="bold" />
                      Link copiado
                    </>
                  ) : (
                    <>
                      <ShareNetwork aria-hidden="true" size={15} weight="bold" />
                      Compartilhar
                    </>
                  )}
                </button>
              </div>

              <p className="rs-hero-facts">
                Windows 10 e 11 · Núcleo de resumos gratuito para sempre · Mantido por{' '}
                <strong>{AUTHOR_HANDLE}</strong>
              </p>
            </div>

            <div className="rs-hero-preview">
              <div className="rs-preview-tabs" role="tablist" aria-label="Exemplos de tela do aplicativo">
                {previewTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activePreview.id === tab.id}
                    className={`rs-preview-tab rs-preview-tab--${tab.tone} ${activePreview.id === tab.id ? 'is-active' : ''}`}
                    onClick={() => setActivePreview(tab)}
                  >
                    <span className="rs-tab-dot" aria-hidden="true" />
                    {tab.label}
                  </button>
                ))}
              </div>
              <figure className="rs-preview-frame">
                <div className="rs-window-bar rs-window-bar--light" aria-hidden="true">
                  <span className="rs-win-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="rs-win-title">ResumoSelect · {activePreview.label}</span>
                  <span className="rs-win-tag rs-win-tag--mit">Grátis (MIT)</span>
                </div>
                <img
                  key={activePreview.id}
                  className="rs-preview-img"
                  src={activePreview.src}
                  alt={activePreview.alt}
                />
              </figure>
            </div>
          </div>
        </section>

        <section id="como-funciona" className="rs-section">
          <div className="rs-container">
            <div className="rs-section-head" data-reveal="">
              <h2>Do PDF ao resumo em 3 passos</h2>
              <p>Menos troca de janela, mais ritmo de leitura.</p>
            </div>

            <ol className="rs-steps">
              {workflowSteps.map((step, index) => (
                <li
                  key={step.number}
                  className={`rs-step-card rs-step-card--${step.tone}`}
                  data-reveal=""
                  style={{ '--reveal-delay': `${index * 70}ms` } as React.CSSProperties}
                >
                  <span className="rs-step-num">{step.number}</span>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </li>
              ))}
            </ol>

            <div className="rs-sound-panel" data-reveal="">
              <div className="rs-sound-copy">
                <h3>Confirmação sonora discreta</h3>
                <p>
                  O aplicativo usa quatro confirmações sonoras curtas para confirmar cada captura
                  sem tirar seu foco. Clique para ouvir.
                </p>
              </div>
              <div className="rs-sound-list">
                {soundShortcuts.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    className={`landing-shortcut-row ${playingSound === item.label ? 'is-playing' : ''}`}
                    onClick={() => handlePlaySound(item.label, item.play)}
                  >
                    <span className="rs-sound-label">
                      <SpeakerHigh aria-hidden="true" size={16} />
                      <span>
                        <strong>{item.label}</strong>
                        <small>{item.hint}</small>
                      </span>
                    </span>
                    <span className="rs-kbd-group">
                      {item.keys.map((key) => (
                        <kbd key={key}>{key}</kbd>
                      ))}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="recursos" className="rs-section rs-section-tinted">
          <div className="rs-container">
            <div className="rs-section-head" data-reveal="">
              <h2>Núcleo gratuito para quem estuda de verdade</h2>
              <p>Tudo abaixo é gratuito, ilimitado e open-source sob Licença MIT.</p>
            </div>

            <dl className="rs-capabilities-grid">
              {capabilities.map((item, index) => {
                const Icon = item.icon
                return (
                  <div
                    key={item.title}
                    className={`rs-capability-item rs-capability-item--${item.tone}`}
                    data-reveal=""
                    style={{ '--reveal-delay': `${(index % 3) * 50}ms` } as React.CSSProperties}
                  >
                    <span className="rs-capability-icon" aria-hidden="true">
                      <Icon size={20} weight="duotone" />
                    </span>
                    <dt>{item.title}</dt>
                    <dd>{item.description}</dd>
                  </div>
                )
              })}
            </dl>
          </div>
        </section>

        <FreemiumSection />

        <section id="aula" className="rs-section rs-lesson" aria-labelledby="lesson-title">
          <div className="rs-container" data-reveal="">
            <div className="rs-section-head">
              <h2 id="lesson-title">Veja o ResumoSelect na prática (6 min)</h2>
              <p>Captura de trechos direto do PDF e organização do resumo em tempo real.</p>
            </div>
            <video
              controls
              playsInline
              preload="none"
              poster="/aula.jpg"
              src="/como-usar.mp4"
              aria-labelledby="lesson-title"
              onPlay={() => { void trackWebEvent('web_video_play') }}
            />
            <a className="rs-link-subtle" href="/como-usar.mp4">Abrir vídeo diretamente (MP4 · 6 min)</a>
          </div>
        </section>

        <section id="depoimentos" className="rs-section">
          <div className="rs-container">
            <div className="rs-section-head" data-reveal="">
              <h2>Exemplos de uso por rotina de estudo</h2>
              <p>Cenários reais para os quais o app foi construído.</p>
            </div>

            <div className="rs-routines-grid">
              {studyRoutines.map((routine, index) => (
                <article
                  key={routine.title}
                  className={`landing-testimonial-slide rs-routine-item rs-routine-item--${routine.tone}`}
                  data-reveal=""
                  style={{ '--reveal-delay': `${(index % 3) * 50}ms` } as React.CSSProperties}
                >
                  <h3>{routine.title}</h3>
                  <p>{routine.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="apoiar" className="rs-section rs-section-support">
          <div className="rs-container">
            <div className="rs-pix-box" data-reveal="">
              <div className="rs-pix-copy">
                <p className="rs-pix-tag">
                  <Heart aria-hidden="true" size={15} weight="fill" />
                  Contribuição voluntária · Núcleo sob Licença MIT
                </p>
                <h2>{PIX_SUPPORT_HEADING}</h2>
                <p>
                  O Pix é uma contribuição voluntária para apoiar correções e atualizações do núcleo
                  gratuito. Ele não desbloqueia os recursos Pro — para isso,{' '}
                  <a className="rs-inline-link" href="#freemium">conheça o Freemium Pro</a>.
                </p>

                <div className="rs-pix-key-box">
                  <span>Chave Pix (aleatória)</span>
                  <code>{PIX_KEY}</code>
                </div>

                <div className="rs-pix-actions">
                  <button
                    type="button"
                    className="rs-btn-primary"
                    onClick={() => void handleCopyPix(PIX_KEY, 'key')}
                  >
                    {copiedKind === 'key' ? <Check aria-hidden="true" size={16} weight="bold" /> : <Copy aria-hidden="true" size={16} />}
                    {copiedKind === 'key' ? 'Chave copiada!' : 'Copiar chave Pix'}
                  </button>
                  <button
                    type="button"
                    className="rs-btn-secondary"
                    onClick={() => void handleCopyPix(PIX_COPY_PASTE, 'brcode')}
                  >
                    {copiedKind === 'brcode' ? <Check aria-hidden="true" size={16} weight="bold" /> : <Copy aria-hidden="true" size={16} />}
                    {copiedKind === 'brcode' ? 'Código copiado!' : 'Copiar Pix Copia e Cola'}
                  </button>
                </div>

                {copiedKind && (
                  <p className="rs-pix-status" role="status" aria-live="polite">
                    {copiedKind === 'key'
                      ? 'Chave Pix copiada para a área de transferência.'
                      : 'Pix Copia e Cola copiado. Basta colar no aplicativo do seu banco.'}
                  </p>
                )}
              </div>

              <div className="rs-pix-qr-column">
                <div className="rs-pix-qr-frame">
                  <img
                    src={PIX_QR_SRC}
                    alt="QR Code Pix para apoiar o ResumoSelect"
                    width={196}
                    height={196}
                  />
                </div>
                <small>Escaneie com o app do seu banco</small>
              </div>
            </div>
          </div>
        </section>

        <section id="perguntas" className="rs-section">
          <div className="rs-container rs-faq-wrap">
            <div className="rs-section-head">
              <h2>Perguntas frequentes</h2>
            </div>

            <div className="rs-faq-list">
              {faqs.map((faq) => (
                <details key={faq.question} className="rs-faq-item">
                  <summary>{faq.question}</summary>
                  <p>{faq.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section id="contato" className="rs-section rs-section-tinted" aria-labelledby="contato-title">
          <div className="rs-container rs-contact-grid" data-reveal="">
            <div className="rs-contact-copy">
              <p className="rs-contact-eyebrow">Canais oficiais e suporte</p>
              <h2 id="contato-title">Contato e suporte do ResumoSelect</h2>
              <p>
                Dúvidas, sugestões ou encontrou algum bug? Fale com o criador ou abra um ticket no
                GitHub.
              </p>
              <div className="rs-contact-actions">
                <a className="rs-btn-primary" href={SUPPORT_MAILTO_URL}>
                  <EnvelopeSimple aria-hidden="true" size={16} weight="bold" />
                  Enviar e-mail
                </a>
                <a
                  className="rs-btn-secondary"
                  href={SUPPORT_TICKET_URL}
                  target="_blank"
                  rel="noreferrer"
                >
                  <GithubLogo aria-hidden="true" size={16} />
                  Abrir ticket no GitHub
                  <ArrowSquareOut aria-hidden="true" size={14} />
                </a>
              </div>
            </div>

            <ul className="rs-contact-list" aria-label="Redes sociais e e-mail de suporte">
              {CREATOR_CONTACTS.map((contact) => (
                <li key={contact.id}>
                  <a
                    className="rs-contact-row"
                    href={contact.href}
                    target={contact.external ? '_blank' : undefined}
                    rel={contact.external ? 'noreferrer' : undefined}
                  >
                    <span className="rs-contact-icon" aria-hidden="true">
                      <ContactIcon id={contact.id} />
                    </span>
                    <span className="rs-contact-meta">
                      <small>
                        {contact.network} · {contact.role}
                      </small>
                      <strong>{contact.handle}</strong>
                    </span>
                    <ArrowSquareOut className="rs-contact-arrow" aria-hidden="true" size={15} />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="rs-footer">
        <div className="rs-container rs-footer-inner">
          <div>
            <strong>ResumoSelect</strong> · Núcleo gratuito (Licença MIT) · Freemium Pro em breve ·{' '}
            <a
              className="rs-footer-handle"
              href="https://www.instagram.com/servidor_ia_br/"
              target="_blank"
              rel="noreferrer"
            >
              {AUTHOR_HANDLE}
            </a>
          </div>
          <div className="rs-footer-links">
            <a href={REPO_URL} target="_blank" rel="noreferrer">GitHub</a>
            <a href={SUPPORT_MAILTO_URL}>{SUPPORT_EMAIL}</a>
            <a href="/privacidade">Privacidade</a>
            <a href="/termos">Termos</a>
          </div>
        </div>
      </footer>
    </div>
  )
}

function ContactIcon({ id }: { id: ContactChannel['id'] }) {
  switch (id) {
    case 'instagram-creator':
    case 'instagram-project':
      return <InstagramLogo size={18} weight="duotone" />
    case 'x-creator':
      return <XLogo size={18} weight="bold" />
    case 'email-support':
      return <EnvelopeSimple size={18} weight="duotone" />
  }
}
