import {
  ArrowRight,
  CaretDown,
  Check,
  DownloadSimple,
  FileDoc,
  FilePdf,
  ImageSquare,
  Keyboard,
  List,
  LockKey,
  MonitorArrowUp,
  Scan,
  ShieldCheck,
  TextT,
  X,
} from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'

import './landing.css'

const RELEASES_URL = 'https://github.com/felipecabraw/resumoselect-releases/releases/latest'

const navigation = [
  { label: 'Como funciona', href: '#como-funciona' },
  { label: 'Recursos', href: '#recursos' },
  { label: 'Privacidade', href: '#privacidade' },
  { label: 'Preço', href: '#preco' },
  { label: 'Perguntas', href: '#perguntas' },
]

const processSteps = [
  {
    title: 'Selecione',
    description: 'Use um atalho para capturar texto selecionado ou uma área da tela.',
    icon: Scan,
  },
  {
    title: 'Organize',
    description: 'Abra tópicos e mantenha cada trecho na ordem em que foi encontrado.',
    icon: TextT,
  },
  {
    title: 'Finalize',
    description: 'Revise no editor e salve o resultado em Word ou PDF.',
    icon: FileDoc,
  },
]

const faqs = [
  {
    question: 'A cobrança já está ativa?',
    answer: 'Sim. Depois dos 7 dias gratuitos, você pode escolher R$ 19,90 por 30 dias ou R$ 159,90 por 12 meses, com opção de parcelamento do plano anual em até 12x no cartão.',
  },
  {
    question: 'A renovação é automática?',
    answer: 'Não nesta versão beta. Cada compra libera o período escolhido e você decide quando renovar, sem cobrança recorrente automática.',
  },
  {
    question: 'Meus textos e imagens vão para a nuvem?',
    answer: 'Não. Documentos, imagens, histórico e preferências ficam no seu computador. O serviço remoto recebe somente dados de conta, acesso, dispositivos e licenças.',
  },
  {
    question: 'O ResumoSelect funciona sem internet?',
    answer: 'O OCR e o trabalho com documentos são locais. Depois da verificação da licença, o aplicativo mantém uma licença offline assinada por até sete dias.',
  },
  {
    question: 'Em quais sistemas posso instalar?',
    answer: 'A versão atual foi desenvolvida para Windows 10 e Windows 11.',
  },
]

function safeHttpsUrl(value: string | undefined, fallback: string) {
  if (!value) return fallback
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.toString() : fallback
  } catch {
    return fallback
  }
}

function useLandingReveal(rootRef: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const targets = [...root.querySelectorAll<HTMLElement>('[data-reveal]')]
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (reducedMotion || !('IntersectionObserver' in window)) {
      targets.forEach((target) => target.classList.add('is-visible'))
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          entry.target.classList.add('is-visible')
          observer.unobserve(entry.target)
        })
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.12 },
    )

    targets.forEach((target) => observer.observe(target))
    return () => observer.disconnect()
  }, [rootRef])
}

function CommercialLink({
  className = '',
  children,
  purchaseUrl: planPurchaseUrl,
}: {
  className?: string
  children: React.ReactNode
  purchaseUrl?: string
}) {
  const purchaseUrl = safeHttpsUrl(
    planPurchaseUrl,
    safeHttpsUrl(import.meta.env.VITE_LANDING_PURCHASE_URL, ''),
  )
  const downloadUrl = safeHttpsUrl(import.meta.env.VITE_LANDING_DOWNLOAD_URL, RELEASES_URL)
  const href = purchaseUrl || downloadUrl

  return (
    <a className={className} href={href} rel="noreferrer" target="_blank">
      {children}
    </a>
  )
}

export function LandingPage() {
  const rootRef = useRef<HTMLElement | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [activeStep, setActiveStep] = useState(0)
  const purchaseEnabled = useMemo(
    () => Boolean(safeHttpsUrl(import.meta.env.VITE_LANDING_PURCHASE_URL, '')),
    [],
  )
  const monthlyPurchaseEnabled = useMemo(
    () => Boolean(safeHttpsUrl(
      import.meta.env.VITE_LANDING_MONTHLY_PURCHASE_URL,
      safeHttpsUrl(import.meta.env.VITE_LANDING_PURCHASE_URL, ''),
    )),
    [],
  )
  const annualPurchaseEnabled = useMemo(
    () => Boolean(safeHttpsUrl(
      import.meta.env.VITE_LANDING_ANNUAL_PURCHASE_URL,
      safeHttpsUrl(import.meta.env.VITE_LANDING_PURCHASE_URL, ''),
    )),
    [],
  )

  useLandingReveal(rootRef)

  useEffect(() => {
    document.documentElement.classList.add('landing-document')
    return () => document.documentElement.classList.remove('landing-document')
  }, [])

  return (
    <main ref={rootRef} className="landing-root">
      <header className="landing-nav-shell">
        <nav className="landing-nav" aria-label="Navegação principal">
          <a className="landing-brand" href="#inicio" aria-label="ResumoSelect, início">
            <img src="/app-icon.png" alt="" width="42" height="42" />
            <span>
              <strong>ResumoSelect</strong>
              <small>Captura inteligente</small>
            </span>
          </a>

          <div className={`landing-nav-links${menuOpen ? ' is-open' : ''}`}>
            {navigation.map((item) => (
              <a key={item.href} href={item.href} onClick={() => setMenuOpen(false)}>
                {item.label}
              </a>
            ))}
          </div>

          <CommercialLink className="landing-button landing-button-small landing-nav-cta">
            {purchaseEnabled ? 'Comprar acesso' : 'Baixar para Windows'}
            <ArrowRight aria-hidden="true" weight="bold" />
          </CommercialLink>

          <button
            className="landing-menu-button"
            type="button"
            aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((current) => !current)}
          >
            {menuOpen ? <X aria-hidden="true" /> : <List aria-hidden="true" />}
          </button>
        </nav>
      </header>

      <section id="inicio" className="landing-hero">
        <div className="landing-hero-copy" data-reveal>
          <span className="landing-eyebrow">ResumoSelect para Windows</span>
          <h1>Da tela ao resumo pronto.</h1>
          <p>Capture textos e imagens sem trocar de janela. Organize por tópicos e exporte em Word ou PDF.</p>
          <div className="landing-actions">
            <CommercialLink className="landing-button landing-button-primary">
              {purchaseEnabled ? 'Comprar acesso' : 'Baixar para Windows'}
              <DownloadSimple aria-hidden="true" weight="bold" />
            </CommercialLink>
            <a className="landing-button landing-button-secondary" href="#como-funciona">
              Ver como funciona
            </a>
          </div>
        </div>

        <figure className="landing-product-shot" data-reveal>
          <div className="landing-window-chrome" aria-hidden="true">
            <span />
            <span />
            <span />
            <strong>ResumoSelect</strong>
          </div>
          <img
            src="/landing/resumoselect-editor-no-pix.webp"
            alt="Tela do ResumoSelect com documento organizado em tópicos e atalhos de captura"
            width="1672"
            height="941"
            fetchPriority="high"
          />
          <figcaption>Editor real do ResumoSelect no Windows</figcaption>
        </figure>
      </section>

      <section className="landing-fact-strip" aria-label="Características principais" data-reveal>
        <span><MonitorArrowUp aria-hidden="true" />Windows 10 e 11</span>
        <span><Scan aria-hidden="true" />OCR offline</span>
        <span><FileDoc aria-hidden="true" />Word e PDF</span>
        <span><LockKey aria-hidden="true" />Dados locais</span>
      </section>

      <section id="como-funciona" className="landing-section landing-process">
        <div className="landing-process-visual" data-reveal>
          <img
            src="/landing/estudo-focado.webp"
            alt="Pessoa estudando com um documento e um notebook"
            width="1440"
            height="960"
            loading="lazy"
          />
        </div>

        <div className="landing-process-copy" data-reveal>
          <h2>Seu material entra no resumo sem quebrar o foco.</h2>
          <p>Do conteúdo aberto na tela ao arquivo final, cada ação tem um atalho claro.</p>

          <div className="landing-process-list" role="tablist" aria-label="Fluxo de uso">
            {processSteps.map((step, index) => {
              const Icon = step.icon
              const active = index === activeStep
              return (
                <button
                  key={step.title}
                  className={active ? 'is-active' : ''}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveStep(index)}
                >
                  <Icon aria-hidden="true" />
                  <span>
                    <strong>{step.title}</strong>
                    <small>{step.description}</small>
                  </span>
                  <ArrowRight aria-hidden="true" className="landing-process-arrow" />
                </button>
              )
            })}
          </div>

          <p className="landing-process-status" role="status">
            {processSteps[activeStep].description}
          </p>
        </div>
      </section>

      <section id="recursos" className="landing-section landing-features">
        <div className="landing-section-heading" data-reveal>
          <h2>Menos troca de janela. Mais conteúdo organizado.</h2>
          <p>As ferramentas centrais trabalham juntas para manter o estudo em movimento.</p>
        </div>

        <div className="landing-bento">
          <article className="landing-feature landing-feature-shortcuts" data-reveal>
            <Keyboard aria-hidden="true" />
            <h3>Capture pelo teclado</h3>
            <p>Texto, imagem, novo tópico e desfazer ficam a um atalho de distância.</p>
            <div className="landing-key-grid" aria-label="Atalhos padrão">
              <kbd>Alt + A</kbd><span>Texto</span>
              <kbd>Alt + S</kbd><span>Imagem</span>
              <kbd>Alt + Q</kbd><span>Tópico</span>
            </div>
          </article>

          <article className="landing-feature landing-feature-image" data-reveal>
            <img
              src="/landing/resumoselect-editor-no-pix.webp"
              alt="Interface do editor com tópicos organizados"
              width="1672"
              height="941"
              loading="lazy"
            />
            <div>
              <ImageSquare aria-hidden="true" />
              <h3>Texto e imagem no mesmo fluxo</h3>
              <p>Recorte, gire, redimensione, adicione legenda e reconheça texto com OCR.</p>
            </div>
          </article>

          <article className="landing-feature landing-feature-local" data-reveal>
            <ShieldCheck aria-hidden="true" />
            <h3>OCR realmente local</h3>
            <p>As imagens não são enviadas a servidores para reconhecimento.</p>
          </article>

          <article className="landing-feature landing-feature-export" data-reveal>
            <div className="landing-export-icons" aria-hidden="true">
              <FileDoc />
              <FilePdf />
            </div>
            <h3>Finalize no formato certo</h3>
            <p>Salve em DOCX editável ou PDF diagramado, com tópicos, listas e imagens.</p>
          </article>
        </div>
      </section>

      <section id="privacidade" className="landing-section landing-privacy" data-reveal>
        <div className="landing-privacy-intro">
          <span className="landing-eyebrow">Privacidade por arquitetura</span>
          <h2>Seu resumo fica no seu computador.</h2>
          <p>O aplicativo foi construído para trabalhar localmente com documentos que podem ser confidenciais.</p>
        </div>
        <div className="landing-privacy-points">
          <div>
            <LockKey aria-hidden="true" />
            <strong>Conteúdo local</strong>
            <span>Textos, imagens, histórico e preferências ficam no Windows.</span>
          </div>
          <div>
            <ShieldCheck aria-hidden="true" />
            <strong>Conta mínima</strong>
            <span>O serviço remoto recebe somente dados de acesso, licença e dispositivos.</span>
          </div>
          <div>
            <MonitorArrowUp aria-hidden="true" />
            <strong>Backups externos</strong>
            <span>Cópias automáticas ficam na pasta Documentos para sobreviver a atualizações.</span>
          </div>
        </div>
      </section>

      <section id="preco" className="landing-section landing-pricing">
        <div className="landing-pricing-copy" data-reveal>
          <span className="landing-eyebrow">Planos simples</span>
          <h2>Escolha seu período de acesso.</h2>
          <p>Continue no plano mensal ou economize R$ 78,90 com 12 meses de ResumoSelect Pro.</p>
          <div className="landing-launch-note">
            <strong>Comece sem pagar</strong>
            <span>Crie sua conta e teste todos os recursos por 7 dias antes de escolher um plano.</span>
          </div>
        </div>

        <div className="landing-plan-grid" data-reveal>
          <article className="landing-price-panel">
            <div className="landing-price">
              <span>Plano mensal</span>
              <strong><small>R$</small> 19,90</strong>
              <small>por 30 dias após o período gratuito</small>
            </div>
            <div className="landing-price-benefits">
              <span><Check aria-hidden="true" weight="bold" />7 dias gratuitos para começar</span>
              <span><Check aria-hidden="true" weight="bold" />Ativação em até 2 dispositivos</span>
              <span><Check aria-hidden="true" weight="bold" />Licença offline por até 7 dias</span>
              <span><Check aria-hidden="true" weight="bold" />Atualizações incluídas</span>
            </div>
            <CommercialLink
              className="landing-button landing-button-secondary landing-price-button"
              purchaseUrl={import.meta.env.VITE_LANDING_MONTHLY_PURCHASE_URL}
            >
              {monthlyPurchaseEnabled ? 'Comprar 30 dias' : 'Baixar para Windows'}
              <ArrowRight aria-hidden="true" weight="bold" />
            </CommercialLink>
            <small className="landing-price-footnote">
              {monthlyPurchaseEnabled
                ? 'Pagamento concluído em ambiente externo seguro.'
                : 'Instale e comece seus 7 dias gratuitos.'}
            </small>
          </article>

          <article className="landing-price-panel landing-price-panel-featured">
            <span className="landing-plan-badge">Melhor valor</span>
            <div className="landing-price">
              <span>Plano anual</span>
              <strong><small>R$</small> 159,90</strong>
              <small>por 12 meses de acesso</small>
              <b>ou em até 12x no cartão</b>
            </div>
            <div className="landing-price-benefits">
              <span><Check aria-hidden="true" weight="bold" />Economize R$ 78,90 no ano</span>
              <span><Check aria-hidden="true" weight="bold" />Ativação em até 2 dispositivos</span>
              <span><Check aria-hidden="true" weight="bold" />Licença offline por até 7 dias</span>
              <span><Check aria-hidden="true" weight="bold" />Atualizações incluídas</span>
            </div>
            <CommercialLink
              className="landing-button landing-button-primary landing-price-button"
              purchaseUrl={import.meta.env.VITE_LANDING_ANNUAL_PURCHASE_URL}
            >
              {annualPurchaseEnabled ? 'Comprar plano anual' : 'Baixar para Windows'}
              <ArrowRight aria-hidden="true" weight="bold" />
            </CommercialLink>
            <small className="landing-price-footnote">
              {annualPurchaseEnabled
                ? 'Pagamento concluído em ambiente externo seguro.'
                : 'Instale e comece seus 7 dias gratuitos.'}
            </small>
          </article>
        </div>
      </section>

      <section id="perguntas" className="landing-section landing-faq">
        <div className="landing-section-heading" data-reveal>
          <h2>Perguntas antes de instalar.</h2>
          <p>O essencial sobre acesso, privacidade e compatibilidade.</p>
        </div>
        <div className="landing-faq-list" data-reveal>
          {faqs.map((faq) => (
            <details key={faq.question}>
              <summary>
                <span>{faq.question}</span>
                <CaretDown aria-hidden="true" />
              </summary>
              <p>{faq.answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="landing-final-cta" data-reveal>
        <div>
          <h2>Capture a ideia antes que o foco escape.</h2>
          <p>Instale no Windows e transforme o material aberto na tela em um documento organizado.</p>
        </div>
        <CommercialLink className="landing-button landing-button-primary">
          {purchaseEnabled ? 'Comprar acesso' : 'Baixar para Windows'}
          <DownloadSimple aria-hidden="true" weight="bold" />
        </CommercialLink>
      </section>

      <footer className="landing-footer">
        <a className="landing-brand" href="#inicio" aria-label="ResumoSelect, início">
          <img src="/app-icon.png" alt="" width="38" height="38" loading="lazy" />
          <span><strong>ResumoSelect</strong><small>Desenvolvido por @projetoddp</small></span>
        </a>
        <div>
          <a href="#privacidade">Privacidade</a>
          <a href="#perguntas">Perguntas</a>
          <a href="mailto:felipecabraw@gmail.com">Suporte</a>
        </div>
        <small>Aplicativo para Windows. Todos os direitos reservados.</small>
      </footer>
    </main>
  )
}
