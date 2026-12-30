import {
  ArrowRight,
  BookOpenText,
  Brain,
  CalendarCheck,
  CheckCircle,
  Clock,
  CreditCard,
  GithubLogo,
  Hammer,
  HandHeart,
  HighlighterCircle,
  LockSimple,
  LockSimpleOpen,
  Megaphone,
  Sparkle,
  Timer,
  UserCircle,
  Waveform,
} from '@phosphor-icons/react'
import { useState } from 'react'

type ProShowcaseTab = {
  id: 'mentor' | 'studio' | 'highlighter' | 'flashcards'
  tone: 'emerald' | 'blue' | 'amber' | 'violet'
  shortLabel: string
  badge: string
  title: string
  summary: string
  highlights: string[]
  screenshotSrc: string
  screenshotAlt: string
}

const PRO_SHOWCASE_TABS: ProShowcaseTab[] = [
  {
    id: 'mentor',
    tone: 'emerald',
    shortLabel: 'Mentor & Edital',
    badge: 'Planejamento & Revisões',
    title: 'Mega Dashboard, Edital Verticalizado e Ciclo de Estudos',
    summary:
      'Acompanhe horas líquidas, revisões espaçadas (1·7·15·30d), contagem para a prova e edital colorido por matéria em um só painel.',
    highlights: [
      'Sessões por Doutrina, Lei Seca, Questões e Jurisprudência',
      'Metas diária e semanal travadas com confirmação',
      'Raio-X automático de taxa de acerto por disciplina',
    ],
    screenshotSrc: '/landing/pro-mentor-real.webp',
    screenshotAlt:
      'Tela real do Mentor de Estudos do ResumoSelect Pro com Mega Dashboard, horas líquidas, revisões e Raio-X por matéria',
  },
  {
    id: 'studio',
    tone: 'blue',
    shortLabel: 'Estúdio PDF & Word',
    badge: 'Leitura + Escrita',
    title: 'PDF ou Word na esquerda, editor rico nível Word na direita',
    summary:
      'Leia e grife sua apostila enquanto monta o caderno ao lado com fontes, alinhamento, tabelas, cores e salvamento automático.',
    highlights: [
      'Tela dividida ajustável (Só Leitor, Dividido ou Só Editor)',
      'Grifos coloridos direto no leitor com envio em 1 clique',
      'Sincronizado em tempo real com exportação DOCX e PDF',
    ],
    screenshotSrc: '/landing/pro-studio-real.webp',
    screenshotAlt:
      'Tela real do Estúdio PDF & Word do ResumoSelect Pro com apostila grifada à esquerda e editor rico à direita',
  },
  {
    id: 'highlighter',
    tone: 'amber',
    shortLabel: 'Extrator de Grifos',
    badge: 'Economia de horas',
    title: 'Transforme PDFs e DOCX já grifados em resumo pronto',
    summary:
      'Arraste apostilas já marcadas e extraia todos os grifos por cor e seção — 100% offline no seu computador.',
    highlights: [
      'Filtro instantâneo por cor (só amarelo ou todas as cores)',
      'Agrupamento automático em tópicos por título e página',
      'Cria um novo resumo ou envia direto ao resumo aberto',
    ],
    screenshotSrc: '/landing/pro-highlighter-real.webp',
    screenshotAlt:
      'Tela real do Extrator de Grifos do ResumoSelect Pro mostrando trechos amarelos e verdes extraídos de um arquivo DOCX',
  },
  {
    id: 'flashcards',
    tone: 'violet',
    shortLabel: 'IA & Flashcards Anki',
    badge: 'Memória ativa',
    title: 'Flashcards estilo Anki (SM-2) e IA Coach dos seus resumos',
    summary:
      'Baralhos organizados por matéria com repetição espaçada SM-2, tutor contextual (@resumo e @mentor) e diagnóstico semanal.',
    highlights: [
      'Algoritmo Anki SM-2 com 4 níveis (Errei, Difícil, Bom, Fácil)',
      'Geração de cartões direto dos seus resumos e PDFs',
      'Diagnóstico semanal das matérias que precisam de atenção',
    ],
    screenshotSrc: '/landing/pro-flashcards-real.webp',
    screenshotAlt:
      'Tela real da aba IA de Estudos e Flashcards Anki SM-2 do ResumoSelect Pro com baralhos por matéria e avaliação de revisão',
  },
]

const PRO_HEADER_EXTRAS = [
  {
    id: 'pomodoro',
    tone: 'emerald' as const,
    title: 'Pomodoro integrado',
    description: 'Ciclos 25/5, 50/10 ou 90/15 no topo do app, somando horas líquidas por matéria.',
    icon: Timer,
  },
  {
    id: 'focus-audio',
    tone: 'violet' as const,
    title: 'Áudio Foco 100% offline',
    description: 'Ruído Marrom, Ruído Rosa, chuva e ondas de concentração direto no app, sem anúncios.',
    icon: Waveform,
  },
]

type NewsItem = {
  title: string
  description: string
}

const recentNews: NewsItem[] = [
  {
    title: 'Gerador de Edital Verticalizado 100% sem IA',
    description:
      'Reconhece matérias em MAIÚSCULAS, separa tópicos 1, 1.1, 1.2.1 e aplica cor única por disciplina.',
  },
  {
    title: 'Mega Dashboard integrado ao edital',
    description: 'Horas líquidas, sequência e progresso conectados a cada matéria e assunto.',
  },
  {
    title: 'Card de Sessão de Estudo',
    description: 'Registre Doutrina, Lei Seca, Questões e Jurisprudência com soma automática.',
  },
  {
    title: 'Metas e data da prova travadas com confirmação',
    description: 'Proteção contra alterações acidentais na meta diária, semanal e data do concurso.',
  },
  {
    title: 'Confirmação ao marcar "Revisado"',
    description: 'Registra data, hora e agenda a próxima revisão espaçada automaticamente.',
  },
  {
    title: 'Checkout Stripe',
    description: 'Fluxo de assinatura preparado no app; cobrança em produção em ativação final.',
  },
]

const inProgressNews: NewsItem[] = [
  {
    title: 'Ativação da cobrança Stripe em produção',
    description: 'Etapa final antes do lançamento oficial do Freemium Pro (mensal e anual).',
  },
  {
    title: 'Sincronização em nuvem dos dados de estudo',
    description: 'Leve metas, sessões, flashcards e revisões entre computadores com segurança.',
  },
  {
    title: 'Relatórios de desempenho por modalidade',
    description: 'Compare horas e rendimento entre Doutrina, Lei Seca, Questões e Jurisprudência.',
  },
  {
    title: 'Mais fontes e APIs públicas',
    description: 'Novas fontes de consulta integradas direto ao ambiente de estudo.',
  },
  {
    title: 'Melhorias guiadas pela comunidade',
    description: 'Priorizamos o que quem estuda todos os dias pede no GitHub e por e-mail.',
  },
]

const FREE_FEATURES = [
  'Captura global de texto, imagem e tópicos por atalho',
  'OCR local em português, pastas por matéria e busca sem acentos',
  'Exportação em Word (DOCX), PDF e arquivo portátil .resumoselect',
  'Uso 100% offline em SQLite local e código aberto (MIT)',
]

const PRO_FEATURES_SUMMARY = [
  'Mentor de Estudos, Mega Dashboard e Edital Verticalizado',
  'Estúdio PDF & Word lado a lado + editor rico nível Word',
  'Extrator automático de grifos de PDF e DOCX',
  'IA Coach, Flashcards Anki (SM-2), Pomodoro e Áudio Foco offline',
]

function TabIcon({ id }: { id: ProShowcaseTab['id'] }) {
  switch (id) {
    case 'mentor':
      return <CalendarCheck aria-hidden="true" size={17} weight="duotone" />
    case 'studio':
      return <BookOpenText aria-hidden="true" size={17} weight="duotone" />
    case 'highlighter':
      return <HighlighterCircle aria-hidden="true" size={17} weight="duotone" />
    case 'flashcards':
      return <Brain aria-hidden="true" size={17} weight="duotone" />
  }
}

export function FreemiumSection() {
  const [activeTabId, setActiveTabId] = useState<ProShowcaseTab['id']>('mentor')
  const activeTab = PRO_SHOWCASE_TABS.find((tab) => tab.id === activeTabId) ?? PRO_SHOWCASE_TABS[0]!

  return (
    <>
      <section id="freemium" className="rs-section rs-section-freemium" aria-labelledby="freemium-title">
        <div className="rs-container">
          <div className="rs-freemium-launch-banner" role="status" data-reveal="">
            <div className="rs-launch-banner-pill">
              <Clock aria-hidden="true" size={15} weight="fill" />
              <span>Lançamento em breve</span>
            </div>
            <p>
              <strong>A versão Freemium Pro será lançada em breve.</strong> O checkout Stripe está
              em ativação final — <strong>ainda não estamos cobrando nada</strong>. Crie sua conta
              gratuita para ser avisado primeiro.
            </p>
          </div>

          <div className="rs-freemium-intro" data-reveal="">
            <div className="rs-freemium-badges">
              <span className="rs-freemium-pill rs-freemium-pill--soon">
                <Sparkle aria-hidden="true" size={14} weight="fill" />
                Checkout Stripe em ativação · Em breve
              </span>
              <span className="rs-freemium-pill rs-freemium-pill--community">
                300+ estudantes ativos na aplicação
              </span>
            </div>

            <h2 id="freemium-title">
              Criar resumos continua 100% gratuito e de código aberto para sempre. Conheça o
              Freemium Pro que chega em breve.
            </h2>

            <p className="rs-freemium-lead">
              Dois blocos transparentes: o <strong>núcleo de resumos gratuito sob Licença MIT</strong>{' '}
              e os <strong>recursos Freemium Pro de código fechado</strong>, em assinatura{' '}
              <strong>mensal ou anual por preço simbólico</strong> quando forem lançados.
            </p>
          </div>

          {/* Interactive Real-App Showcase ("Degustação real") */}
          <div className="rs-pro-stage" id="recursos-pro" data-reveal="">
            <div className="rs-pro-stage-head">
              <div>
                <span className="rs-stage-eyebrow">Prévia real do aplicativo desktop</span>
                <h3>Veja por dentro os recursos novos do Freemium Pro</h3>
              </div>
              <span className="rs-stage-status">Prints reais da versão em lançamento</span>
            </div>

            <div className="rs-pro-tabs" role="tablist" aria-label="Telas reais do ResumoSelect Pro">
              {PRO_SHOWCASE_TABS.map((tab) => {
                const isActive = tab.id === activeTab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`rs-pro-tab rs-pro-tab--${tab.tone} ${isActive ? 'is-active' : ''}`}
                    onClick={() => setActiveTabId(tab.id)}
                  >
                    <TabIcon id={tab.id} />
                    <span>{tab.shortLabel}</span>
                  </button>
                )
              })}
            </div>

            <div className={`rs-pro-stage-grid rs-pro-stage-grid--${activeTab.tone}`}>
              <figure className="rs-pro-screen-frame">
                <div className="rs-window-bar" aria-hidden="true">
                  <span className="rs-win-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="rs-win-title">ResumoSelect Pro · {activeTab.shortLabel}</span>
                  <span className="rs-win-tag">Em breve</span>
                </div>
                <img
                  key={activeTab.id}
                  className="rs-pro-real-shot"
                  src={activeTab.screenshotSrc}
                  alt={activeTab.screenshotAlt}
                  loading="lazy"
                />
              </figure>

              <div className="rs-pro-stage-copy">
                <span className={`rs-pro-pill-tone rs-pro-pill-tone--${activeTab.tone}`}>
                  <TabIcon id={activeTab.id} />
                  {activeTab.badge}
                </span>
                <h4>{activeTab.title}</h4>
                <p>{activeTab.summary}</p>
                <ul className="rs-pro-highlights">
                  {activeTab.highlights.map((bullet) => (
                    <li key={bullet}>
                      <CheckCircle aria-hidden="true" size={16} weight="fill" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>

                <div className="rs-pro-thumbs" aria-label="Atalhos das telas reais">
                  {PRO_SHOWCASE_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      className={`rs-pro-thumb ${tab.id === activeTab.id ? 'is-active' : ''}`}
                      onClick={() => setActiveTabId(tab.id)}
                    >
                      <img src={tab.screenshotSrc} alt="" loading="lazy" />
                      <span>{tab.shortLabel}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rs-pro-extras-row">
              {PRO_HEADER_EXTRAS.map((extra) => {
                const Icon = extra.icon
                return (
                  <div key={extra.id} className={`rs-pro-extra-chip rs-pro-extra-chip--${extra.tone}`}>
                    <span className="rs-pro-extra-icon" aria-hidden="true">
                      <Icon size={20} weight="duotone" />
                    </span>
                    <div>
                      <strong>{extra.title}</strong>
                      <p>{extra.description}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div
            className="rs-tier-compare"
            role="group"
            aria-label="Comparativo entre o núcleo gratuito open-source e os recursos Freemium Pro"
            data-reveal=""
          >
            <article className="rs-tier-card rs-tier-card--free" aria-labelledby="tier-free-title">
              <div className="rs-tier-head">
                <span className="rs-tier-label rs-tier-label--free">
                  <LockSimpleOpen aria-hidden="true" size={15} weight="bold" />
                  Disponível agora · Licença MIT
                </span>
                <h3 id="tier-free-title">100% gratuito e open-source (Licença MIT)</h3>
                <p>
                  O recurso de <strong>resumos</strong> é gratuito, ilimitado e MIT para sempre. Sem
                  conta obrigatória e sem anúncios.
                </p>
              </div>
              <ul>
                {FREE_FEATURES.map((item) => (
                  <li key={item}>
                    <CheckCircle aria-hidden="true" size={16} weight="fill" />
                    {item}
                  </li>
                ))}
              </ul>
              <a
                className="rs-btn-secondary rs-tier-action"
                href="https://github.com/felipecabraw/resumoselect"
                target="_blank"
                rel="noreferrer"
              >
                <GithubLogo aria-hidden="true" size={16} />
                Ver o código no GitHub
              </a>
            </article>

            <article className="rs-tier-card rs-tier-card--pro" aria-labelledby="tier-pro-title">
              <div className="rs-tier-head">
                <span className="rs-tier-label rs-tier-label--pro">
                  <LockSimple aria-hidden="true" size={15} weight="bold" />
                  Lançamento em breve · Assinatura simbólica
                </span>
                <h3 id="tier-pro-title">Recursos Freemium Pro (código fechado, pagos)</h3>
                <p>
                  Inclui tudo do núcleo gratuito + os módulos avançados de estudo para acelerar sua
                  preparação.
                </p>
              </div>
              <ul>
                {PRO_FEATURES_SUMMARY.map((item) => (
                  <li key={item}>
                    <CheckCircle aria-hidden="true" size={16} weight="fill" />
                    {item}
                  </li>
                ))}
              </ul>
              <p className="rs-tier-note">
                <CreditCard aria-hidden="true" size={16} weight="duotone" />
                <span>
                  Lançamento em breve via <strong>Stripe</strong> (cartão mensal; cartão ou Pix no
                  anual). <strong>Ainda não estamos cobrando</strong>.
                </span>
              </p>
              <a className="rs-btn-primary rs-tier-action" href="#/criar-conta">
                <UserCircle aria-hidden="true" size={16} weight="duotone" />
                Criar conta gratuita e ser avisado
              </a>
            </article>
          </div>

          <div className="rs-freemium-manifesto" data-reveal="">
            <div className="rs-freemium-manifesto-copy">
              <span className="rs-freemium-manifesto-kicker">De concurseiro para concurseiro</span>
              <h3>
                Gostou da aplicação? Desbloqueie os recursos Freemium por um valor simbólico e ajude
                nosso projeto a continuar crescendo!
              </h3>
              <p>
                Quem quiser apenas resumir sempre terá a ferramenta grátis; quem quiser os módulos
                Pro poderá assinar assim que o lançamento abrir.
              </p>
            </div>
            <div className="rs-freemium-manifesto-actions">
              <a className="rs-btn-primary rs-btn-lg" href="#/criar-conta">
                <UserCircle aria-hidden="true" size={18} weight="duotone" />
                Criar conta gratuita
                <ArrowRight aria-hidden="true" size={16} />
              </a>
              <a className="rs-btn-secondary rs-btn-lg" href="#recursos-pro">
                Conhecer o Freemium Pro
              </a>
              <a className="rs-link-subtle rs-manifesto-pix" href="#apoiar">
                Prefere contribuir de forma voluntária via Pix?
              </a>
            </div>
          </div>
        </div>
      </section>

      <section
        id="por-que-freemium"
        className="rs-section rs-section-why"
        aria-labelledby="why-freemium-title"
      >
        <div className="rs-container rs-why-grid" data-reveal="">
          <div className="rs-why-copy">
            <span className="rs-why-kicker">
              <HandHeart aria-hidden="true" size={15} weight="fill" />
              Transparência
            </span>
            <h2 id="why-freemium-title">Por que criamos o Freemium?</h2>
            <p>
              Começamos pedindo apenas apoio voluntário via Pix, mas{' '}
              <strong>o apoio voluntário não foi suficiente para cobrir os custos reais</strong> de
              manter o projeto no ar.
            </p>
            <p>
              Os módulos extras viram assinatura por <strong>valor simbólico</strong>, enquanto o
              núcleo de resumos segue <strong>gratuito e MIT</strong> — sem anúncios e sem cortar o
              que já era livre.
            </p>
          </div>
          <div className="rs-why-costs">
            <h3>Para onde vai o valor</h3>
            <ul>
              <li>
                <strong>Nuvem e banco de dados (Supabase)</strong>
                <span>Contas, sincronização e avisos.</span>
              </li>
              <li>
                <strong>Atualizações assinadas</strong>
                <span>Entrega automática e segura no Windows.</span>
              </li>
              <li>
                <strong>Domínio e hospedagem</strong>
                <span>Site oficial e Área do aluno.</span>
              </li>
              <li>
                <strong>Desenvolvimento contínuo</strong>
                <span>Correções, suporte e novos recursos.</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section id="novidades" className="rs-section rs-section-news" aria-labelledby="news-title">
        <div className="rs-container">
          <div className="rs-section-head" data-reveal="">
            <h2 id="news-title">Novidades e em desenvolvimento</h2>
            <p>O que já chegou ao aplicativo e o que entra no ar no lançamento do Freemium Pro.</p>
          </div>

          <div className="rs-news-grid" data-reveal="">
            <article className="rs-news-card rs-news-card--done" aria-labelledby="news-recent-title">
              <h3 id="news-recent-title">
                <Megaphone aria-hidden="true" size={18} weight="duotone" />
                Novidades recentes
                <span className="rs-news-status">Disponível</span>
              </h3>
              <ul>
                {recentNews.map((item) => (
                  <li key={item.title}>
                    <strong>{item.title}</strong>
                    <span>{item.description}</span>
                  </li>
                ))}
              </ul>
            </article>

            <article className="rs-news-card rs-news-card--wip" aria-labelledby="news-wip-title">
              <h3 id="news-wip-title">
                <Hammer aria-hidden="true" size={18} weight="duotone" />
                Em implementação
                <span className="rs-news-status rs-news-status--wip">Em breve</span>
              </h3>
              <ul>
                {inProgressNews.map((item) => (
                  <li key={item.title}>
                    <strong>{item.title}</strong>
                    <span>{item.description}</span>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </div>
      </section>
    </>
  )
}
