import {
  ArrowRight,
  ArrowSquareOut,
  Check,
  Copy,
  DownloadSimple,
  EnvelopeSimple,
  GithubLogo,
  Heart,
  InstagramLogo,
  List,
  PlayCircle,
  ShareNetwork,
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
  PIX_SUPPORT_COPY,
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
  { label: 'Apoiar', href: '#apoiar' },
  { label: 'Perguntas', href: '#perguntas' },
  { label: 'Contato', href: '#contato' },
]

const workflowSteps = [
  {
    number: '01',
    title: 'Abra seu material de estudo',
    body: 'Leia um PDF, apostila, legislação ou assista à aula normalmente. O ResumoSelect fica pronto em segundo plano esperando seus atalhos.',
  },
  {
    number: '02',
    title: 'Capture no ritmo da leitura',
    body: 'Selecione texto (Alt + A ou botão do meio do mouse), recorte tabelas e gráficos da tela (Alt + S) ou abra um novo tópico (Alt + Q) sem trocar de janela.',
  },
  {
    number: '03',
    title: 'Organize, sincronize e exporte',
    body: 'Agrupe resumos por pasta de matéria, revise com busca sem acentos, sincronize opcionalmente entre computadores e exporte em Word (DOCX) ou PDF.',
  },
]

const capabilities = [
  {
    title: 'Captura de texto por atalho global',
    description: 'Leva o trecho selecionado direto para o resumo, corrigindo quebras de linha e hifenização de PDFs automaticamente.',
  },
  {
    title: 'Recorte de tela e edição de imagens',
    description: 'Capture quadros, esquemas e slides, depois recorte, gire, redimensione e adicione legendas dentro do próprio documento.',
  },
  {
    title: 'OCR local em português',
    description: 'Transforme imagens capturadas em texto editável diretamente no seu computador, sem enviar o conteúdo para terceiros.',
  },
  {
    title: 'Biblioteca por matéria e tópicos',
    description: 'Organize resumos em pastas, mova ou exclua em lote, use busca sem acentos e mantenha o histórico de revisões e lixeira.',
  },
  {
    title: 'Sincronização opcional na nuvem',
    description: 'Trabalhe 100% offline em SQLite local ou entre com sua conta gratuita para manter pastas, resumos e imagens sincronizados entre computadores.',
  },
  {
    title: 'Exportação limpa e arquivo portátil',
    description: 'Exporte em Word (DOCX), PDF pesquisável ou no formato portátil .resumoselect, além de importar arquivos DOCX existentes.',
  },
]

const studyRoutines = [
  {
    title: 'Organização de leituras extensas',
    body: 'Ao ler doutrina ou PDFs longos, cada trecho relevante entra no tópico certo por atalho, evitando dezenas de janelas de copiar e colar.',
  },
  {
    title: 'Revisão antes da prova',
    body: 'Com pastas por disciplina e busca instantânea sem acentos, você localiza conceitos, artigos e imagens capturadas em segundos.',
  },
  {
    title: 'Doutrina, lei e observações',
    body: 'Combine trechos de lei seca, quadros sinóticos capturados como imagem e anotações próprias em um único documento contínuo.',
  },
  {
    title: 'Estudo em dois computadores',
    body: 'Comece o resumo no desktop de casa, continue no notebook usando a sincronização opcional ou exporte um arquivo portátil .resumoselect.',
  },
  {
    title: 'Material pronto para imprimir',
    body: 'Finalize em DOCX editável para ajustes no Word ou gere um PDF paginado para ler no tablet e imprimir.',
  },
]

const faqs = [
  {
    question: 'O ResumoSelect é realmente gratuito?',
    answer:
      'Sim. O principal recurso da aplicação — criar, capturar, organizar e exportar seus resumos — é e continuará sendo 100% gratuito e de código aberto sob a Licença MIT para sempre. Em breve lançaremos também a versão Freemium Pro opcional, com assinatura mensal ou anual por preço simbólico para ajudar nos custos de infraestrutura e liberar módulos extras avançados de estudo.',
  },
  {
    question: 'Preciso criar conta para usar?',
    answer:
      'Não. Todos os recursos de captura, edição, OCR local, pastas, backups e exportação funcionam offline sem conta. O login é totalmente opcional e serve apenas para sincronizar sua biblioteca entre computadores.',
  },
  {
    question: 'Para que servem os sons de captura?',
    answer:
      'Cada ação importante emite uma confirmação sonora curta para avisar que o texto, a imagem ou o tópico entrou no resumo sem precisar olhar para a janela do aplicativo. Eles podem ser pausados junto com os atalhos.',
  },
  {
    question: 'Meus resumos ficam no meu computador?',
    answer:
      'Sim. Seus documentos, imagens, histórico e lixeira são salvos localmente em SQLite. Se você optar por ativar a sincronização na nuvem, os dados ficam restritos à sua conta com controle de acesso por usuário.',
  },
  {
    question: 'Em quais sistemas funciona?',
    answer: 'A versão desktop atual é compilada para Windows 10 e Windows 11 (64 bits).',
  },
]

const soundShortcuts = [
  {
    label: 'Capturar texto',
    keys: ['Alt', 'A'],
    hint: 'Confirma a entrada de um trecho de texto no resumo.',
    play: playTextCapturedSound,
  },
  {
    label: 'Capturar imagem',
    keys: ['Alt', 'S'],
    hint: 'Confirma o recorte de uma área da tela.',
    play: playImageCapturedSound,
  },
  {
    label: 'Abrir novo tópico',
    keys: ['Alt', 'Q'],
    hint: 'Sinaliza a abertura de um novo tópico de organização.',
    play: playTopicCapturedSound,
  },
  {
    label: 'Desfazer captura',
    keys: ['Alt', 'Z'],
    hint: 'Confirma a remoção do último item capturado.',
    play: playUndoSound,
  },
]

const previewTabs = [
  {
    id: 'constitucional',
    label: 'Direito Constitucional',
    src: '/landing/resumoselect-constitucional.webp',
    alt: 'Tela do ResumoSelect com resumo de Direito Constitucional organizado em tópicos',
  },
  {
    id: 'civil',
    label: 'Direito Civil',
    src: '/landing/resumoselect-direito-civil.webp',
    alt: 'Tela do ResumoSelect com resumo de Direito Civil e formatação',
  },
  {
    id: 'penal',
    label: 'Direito Penal',
    src: '/landing/resumoselect-penal.webp',
    alt: 'Tela do ResumoSelect com resumo de Direito Penal e capturas',
  },
]

export function LandingPage() {
  const landingRef = useRef<HTMLDivElement | null>(null)
  const [activePreview, setActivePreview] = useState(previewTabs[0]!)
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
              <p className="rs-hero-note">Gratuito para Windows · Código aberto (Licença MIT)</p>
              <h1>Construa seus resumos enquanto lê, sem sair do PDF ou da aula.</h1>
              <p className="rs-hero-lead">
                Selecione texto, recorte gráficos da tela e organize tudo em tópicos por atalho
                global. Funciona offline no seu computador, sincroniza entre máquinas quando você
                quiser e exporta direto para Word e PDF.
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
                  Baixar para Windows
                  <ArrowRight aria-hidden="true" size={16} />
                </a>
                <a className="rs-btn-secondary rs-btn-lg" href="#aula">
                  <PlayCircle aria-hidden="true" size={21} weight="fill" />
                  Assistir à aula (6 min)
                </a>
                <button
                  type="button"
                  className="rs-btn-secondary rs-btn-lg"
                  onClick={() => { void handleShareSite() }}
                  aria-label="Compartilhar o link do ResumoSelect"
                >
                  {copiedKind === 'share' ? (
                    <>
                      <Check aria-hidden="true" size={18} weight="bold" />
                      Link copiado!
                    </>
                  ) : (
                    <>
                      <ShareNetwork aria-hidden="true" size={18} weight="bold" />
                      Compartilhar
                    </>
                  )}
                </button>
              </div>

              <p className="rs-hero-facts">
                Windows 10 e 11 · Sem planos ou assinaturas · Mantido por <strong>{AUTHOR_HANDLE}</strong>
                {' · '}
                <a className="rs-hero-student-link" href="#/criar-conta">
                  Criar conta na Área do aluno
                </a>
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
                    className={activePreview.id === tab.id ? 'is-active' : ''}
                    onClick={() => setActivePreview(tab)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <figure className="rs-preview-frame">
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

        <section id="aula" className="rs-section rs-lesson" aria-labelledby="lesson-title">
          <div className="rs-container" data-reveal="">
            <div className="rs-section-head">
              <h2 id="lesson-title">Como usar o ResumoSelect</h2>
              <p>Veja como selecionar trechos de um PDF e organizar seu resumo. Use a tela cheia para acompanhar as duas janelas.</p>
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

        <section id="como-funciona" className="rs-section">
          <div className="rs-container">
            <div className="rs-section-head" data-reveal="">
              <h2>Como funciona no dia a dia</h2>
              <p>
                Menos alternância entre janelas, mais foco na leitura. Três passos diretos da
                pesquisa até o material revisado.
              </p>
            </div>

            <ol className="rs-steps">
              {workflowSteps.map((step, index) => (
                <li
                  key={step.number}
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
                  O aplicativo usa quatro confirmações sonoras curtas para avisar cada captura sem
                  interromper sua leitura. Clique nos atalhos para ouvir.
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
              <h2>Recursos pensados para quem estuda de verdade</h2>
              <p>
                Tudo incluído gratuitamente na mesma instalação, sem versões travadas ou recursos
                escondidos atrás de assinatura.
              </p>
            </div>

            <dl className="rs-capabilities-grid">
              {capabilities.map((item, index) => (
                <div
                  key={item.title}
                  className="rs-capability-item"
                  data-reveal=""
                  style={{ '--reveal-delay': `${(index % 2) * 60}ms` } as React.CSSProperties}
                >
                  <dt>{item.title}</dt>
                  <dd>{item.description}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="depoimentos" className="rs-section">
          <div className="rs-container">
            <div className="rs-section-head" data-reveal="">
              <h2>Exemplos de uso por rotina de estudo</h2>
              <p>
                Cenários reais para os quais a ferramenta foi construída — sem depoimentos
                inventados.
              </p>
            </div>

            <div className="rs-routines-grid">
              {studyRoutines.map((routine, index) => (
                <article
                  key={routine.title}
                  className="landing-testimonial-slide rs-routine-item"
                  data-reveal=""
                  style={{ '--reveal-delay': `${(index % 3) * 60}ms` } as React.CSSProperties}
                >
                  <h3>{routine.title}</h3>
                  <p>{routine.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <FreemiumSection />

        <section id="apoiar" className="rs-section rs-section-support">
          <div className="rs-container">
            <div className="rs-pix-box" data-reveal="">
              <div className="rs-pix-copy">
                <p className="rs-pix-tag">
                  <Heart aria-hidden="true" size={15} weight="fill" />
                  Projeto gratuito · Licença MIT
                </p>
                <h2>{PIX_SUPPORT_HEADING}</h2>
                <p>{PIX_SUPPORT_COPY}</p>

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
                    width={212}
                    height={212}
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
              <p className="rs-hero-note">Canais oficiais e suporte</p>
              <h2 id="contato-title">Contato e suporte do ResumoSelect</h2>
              <p>
                Dúvidas, sugestões ou encontrou algum bug? Fale diretamente com o criador pelos
                canais oficiais, envie um e-mail de suporte ou abra um ticket no GitHub.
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
            <strong>ResumoSelect</strong> · Gratuito sob Licença MIT · Desenvolvido por{' '}
            <a
              className="rs-footer-handle"
              href="https://www.instagram.com/servidor_ia_br/"
              target="_blank"
              rel="noreferrer"
            >
              {AUTHOR_HANDLE}
            </a>{' '}
            (
            <a
              className="rs-footer-handle"
              href="https://www.instagram.com/felipecabraw/"
              target="_blank"
              rel="noreferrer"
            >
              @felipecabraw
            </a>
            )
          </div>
          <div className="rs-footer-links">
            <a href={SUPPORT_MAILTO_URL}>{SUPPORT_EMAIL}</a>
            <a href="https://x.com/felipecabraw" target="_blank" rel="noreferrer">
              X (@felipecabraw)
            </a>
            <a href={REPO_URL} target="_blank" rel="noreferrer">GitHub</a>
            <a href="/privacidade">Privacidade</a>
            <a href="/termos">Termos</a>
            <a href="#apoiar">Apoiar via Pix</a>
          </div>
        </div>
      </footer>
    </div>
  )
}

function ContactIcon({ id }: { id: ContactChannel['id'] }) {
  if (id === 'x-creator') return <XLogo size={18} weight="bold" />
  if (id === 'email-support') return <EnvelopeSimple size={18} weight="duotone" />
  return <InstagramLogo size={18} weight="duotone" />
}
