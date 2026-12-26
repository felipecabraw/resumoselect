import {
  ArrowRight,
  BookOpenText,
  CalendarCheck,
  ChartLineUp,
  CheckCircle,
  HighlighterCircle,
  Sparkle,
  Timer,
  UserCircle,
  Waveform,
} from '@phosphor-icons/react'

type ProFeatureShowcase = {
  id: string
  badge: string
  title: string
  summary: string
  studentExample: string
}

const proFeatures: ProFeatureShowcase[] = [
  {
    id: 'doc-studio',
    badge: 'Leitura + Escrita',
    title: 'Estúdio de Leitura (PDF e Word lado a lado + Editor avançado)',
    summary:
      'Abra sua apostila PDF ou documento Word na metade esquerda da tela enquanto constrói um caderno completo na direita, com formatação nível Word (alinhamento justificado, escolha de fontes, tabelas, cores e listas).',
    studentExample:
      'Você lê uma aula de 80 páginas em PDF e monta tabelas comparativas de prazos e súmulas na hora, sem alternar janelas nem precisar refazer o layout no Word depois.',
  },
  {
    id: 'highlighter',
    badge: 'Economia de horas',
    title: 'Extrator automático de grifos de PDF e DOCX',
    summary:
      'Importe automaticamente todos os trechos já grifados em apostilas, livros em PDF e documentos Word — preservando cores de destaque e referência de página em um clique.',
    studentExample:
      'Já grifou toda a lei seca ou uma doutrina inteira nos últimos meses? Em segundos, todos os seus grifos viram um resumo organizado por cor e assunto, sem redigitar uma linha.',
  },
  {
    id: 'pomodoro',
    badge: 'Foco mensurável',
    title: 'Pomodoro integrado e controle de tempo líquido',
    summary:
      'Cronômetro de foco e pausas acoplado ao topo do aplicativo, registrando automaticamente suas horas líquidas por matéria sem depender de planilhas ou apps externos.',
    studentExample:
      'Você inicia um bloco de 50 minutos em Direito Penal; ao concluir, o tempo já entra automaticamente na sua meta semanal enquanto seu resumo cresce.',
  },
  {
    id: 'focus-audio',
    badge: 'Concentração offline',
    title: 'Áudio Foco científico (100% offline e sem anúncios)',
    summary:
      'Gerador nativo de paisagens sonoras e frequências para estudo profundo (Ruído Marrom, Ruído Rosa, Chuva Suave e ondas Alpha/Beta) tocando direto no aplicativo.',
    studentExample:
      'Estudando em um ambiente barulhento? Ative Ruído Marrom + Chuva com um clique sem precisar abrir YouTube ou se distrair com recomendações.',
  },
  {
    id: 'mentor',
    badge: 'Memória de longo prazo',
    title: 'Mentor de Revisões espaçadas e contagem para a prova',
    summary:
      'Agendamento inteligente de revisões (24h, 7 dias, 15 dias e 30 dias), contagem regressiva para a data do seu concurso e fila diária do que revisar primeiro.',
    studentExample:
      'Finalizou o resumo de Atos Administrativos hoje? O Mentor programa suas revisões futuras e avisa exatamente quando voltar ao tema antes da curva de esquecimento.',
  },
  {
    id: 'ai-coach',
    badge: 'Diagnóstico semanal',
    title: 'Relatório inteligente de desempenho e constância',
    summary:
      'Cruza sua produção de resumos, horas líquidas e disciplinas estudadas para mostrar pontos fortes, ritmo da semana e matérias que ficaram esquecidas.',
    studentExample:
      'No domingo você enxerga em 10 segundos que dedicou 60% da semana a Constitucional e deixou Tributário parado há 11 dias — corrigindo a rota a tempo.',
  },
]

function FeatureIllustration({ id }: { id: string }) {
  switch (id) {
    case 'doc-studio':
      return (
        <div className="rs-pro-mockup rs-pro-mockup--split" aria-hidden="true">
          <div className="rs-mock-pane">
            <div className="rs-mock-bar">
              <span>Aula_04_Constitucional.pdf</span>
              <small>Pág. 18</small>
            </div>
            <div className="rs-mock-lines">
              <span className="w-90" />
              <span className="w-100 is-highlight" />
              <span className="w-75 is-highlight" />
              <span className="w-85" />
            </div>
          </div>
          <div className="rs-mock-pane rs-mock-pane--editor">
            <div className="rs-mock-toolbar">
              <b>B</b>
              <i>I</i>
              <span>Justif.</span>
              <span>Tabela</span>
            </div>
            <div className="rs-mock-table">
              <div>
                <strong>Remédio</strong>
                <strong>Objeto</strong>
              </div>
              <div>
                <span>MS</span>
                <span>Direito líquido e certo</span>
              </div>
              <div>
                <span>HC</span>
                <span>Locomoção</span>
              </div>
            </div>
          </div>
        </div>
      )

    case 'highlighter':
      return (
        <div className="rs-pro-mockup rs-pro-mockup--extract" aria-hidden="true">
          <div className="rs-mock-source">
            <div className="rs-mock-file-chip">
              <HighlighterCircle size={14} weight="fill" />
              <span>Lei_8112_grifada.pdf</span>
            </div>
            <div className="rs-mock-hl is-yellow">Art. 37 — Legalidade e eficiência</div>
            <div className="rs-mock-hl is-green">Súmula 473 — Autotutela</div>
          </div>
          <div className="rs-mock-arrow">→</div>
          <div className="rs-mock-output">
            <div className="rs-mock-out-row">
              <span className="rs-dot is-yellow" />
              <span>2 blocos · Pág. 12</span>
            </div>
            <div className="rs-mock-out-row">
              <span className="rs-dot is-green" />
              <span>1 bloco · Pág. 19</span>
            </div>
            <div className="rs-mock-pill-ok">Pronto no resumo</div>
          </div>
        </div>
      )

    case 'pomodoro':
      return (
        <div className="rs-pro-mockup rs-pro-mockup--pomodoro" aria-hidden="true">
          <div className="rs-mock-pomo-top">
            <span className="rs-mock-pomo-badge">
              <Timer size={13} weight="fill" />
              Foco ativo
            </span>
            <small>Ciclo 3 de 4</small>
          </div>
          <div className="rs-mock-pomo-time">42:15</div>
          <div className="rs-mock-progress">
            <span style={{ width: '74%' }} />
          </div>
          <div className="rs-mock-pomo-foot">
            <span>Direito Penal</span>
            <strong>2h 30min líquidos hoje</strong>
          </div>
        </div>
      )

    case 'focus-audio':
      return (
        <div className="rs-pro-mockup rs-pro-mockup--audio" aria-hidden="true">
          <div className="rs-mock-audio-head">
            <span>
              <Waveform size={14} weight="bold" />
              Áudio Foco
            </span>
            <small>100% offline</small>
          </div>
          <div className="rs-mock-slider-row">
            <span>Ruído Marrom</span>
            <div className="rs-mock-slider">
              <span style={{ width: '70%' }} />
            </div>
          </div>
          <div className="rs-mock-slider-row">
            <span>Chuva Suave</span>
            <div className="rs-mock-slider">
              <span style={{ width: '42%' }} />
            </div>
          </div>
          <div className="rs-mock-waves">
            <i style={{ height: '10px' }} />
            <i style={{ height: '18px' }} />
            <i style={{ height: '13px' }} />
            <i style={{ height: '22px' }} />
            <i style={{ height: '15px' }} />
            <i style={{ height: '20px' }} />
            <i style={{ height: '11px' }} />
            <i style={{ height: '16px' }} />
          </div>
        </div>
      )

    case 'mentor':
      return (
        <div className="rs-pro-mockup rs-pro-mockup--mentor" aria-hidden="true">
          <div className="rs-mock-mentor-head">
            <span>
              <CalendarCheck size={14} weight="fill" />
              Revisões programadas
            </span>
            <strong>48 dias p/ prova</strong>
          </div>
          <div className="rs-mock-timeline">
            <span className="is-done">24h ✓</span>
            <span className="is-done">7d ✓</span>
            <span className="is-today">15d · Hoje</span>
            <span>30d</span>
          </div>
          <div className="rs-mock-mentor-task">Atos Administrativos · 14 blocos para revisar</div>
        </div>
      )

    default:
      return (
        <div className="rs-pro-mockup rs-pro-mockup--coach" aria-hidden="true">
          <div className="rs-mock-coach-head">
            <span>
              <ChartLineUp size={14} weight="bold" />
              Equilíbrio da semana
            </span>
            <small>14h 15min</small>
          </div>
          <div className="rs-mock-bars">
            <div className="rs-mock-bar-row">
              <span>Constitucional</span>
              <div>
                <i style={{ width: '88%' }} />
              </div>
              <b>5h20</b>
            </div>
            <div className="rs-mock-bar-row">
              <span>Administrativo</span>
              <div>
                <i style={{ width: '68%' }} />
              </div>
              <b>4h10</b>
            </div>
            <div className="rs-mock-bar-row is-warn">
              <span>Tributário</span>
              <div>
                <i style={{ width: '18%' }} />
              </div>
              <b>0h45</b>
            </div>
          </div>
        </div>
      )
  }
}

function FeatureIcon({ id }: { id: string }) {
  switch (id) {
    case 'doc-studio':
      return <BookOpenText aria-hidden="true" size={18} weight="duotone" />
    case 'highlighter':
      return <HighlighterCircle aria-hidden="true" size={18} weight="duotone" />
    case 'pomodoro':
      return <Timer aria-hidden="true" size={18} weight="duotone" />
    case 'focus-audio':
      return <Waveform aria-hidden="true" size={18} weight="duotone" />
    case 'mentor':
      return <CalendarCheck aria-hidden="true" size={18} weight="duotone" />
    default:
      return <ChartLineUp aria-hidden="true" size={18} weight="duotone" />
  }
}

export function FreemiumSection() {
  return (
    <section id="freemium" className="rs-section rs-section-freemium" aria-labelledby="freemium-title">
      <div className="rs-container">
        <div className="rs-freemium-intro" data-reveal="">
          <div className="rs-freemium-badges">
            <span className="rs-freemium-pill rs-freemium-pill--soon">
              <Sparkle aria-hidden="true" size={14} weight="fill" />
              Lançamento dos recursos pagos em breve
            </span>
            <span className="rs-freemium-pill rs-freemium-pill--community">
              300+ estudantes ativos na aplicação
            </span>
          </div>

          <h2 id="freemium-title">
            Criar resumos continua 100% gratuito e de código aberto para sempre. Conheça a versão
            Freemium Pro.
          </h2>

          <p className="rs-freemium-lead">
            O coração do ResumoSelect — capturar textos e imagens, organizar tópicos, usar OCR local
            e exportar seus resumos — <strong>permanece 100% gratuito e sob Licença MIT para sempre</strong>.
            Porém, com o crescimento acelerado para <strong>mais de 300 estudantes ativos</strong> e
            os custos reais de infraestrutura (nuvem, banco de dados e atualizações assinadas),
            estamos lançando a versão <strong>Freemium Pro</strong>, com assinatura{' '}
            <strong>mensal ou anual por preço simbólico</strong> para quem deseja ferramentas extras
            de alta performance e quer ajudar o projeto a avançar cada vez mais.
          </p>
        </div>

        <div className="rs-tier-compare" aria-label="Comparativo entre Gratuito para sempre e Freemium Pro" data-reveal="">
          <article className="rs-tier-card rs-tier-card--free">
            <div className="rs-tier-head">
              <span className="rs-tier-label">Gratuito para sempre · Licença MIT</span>
              <h3>Fazer resumos (Essencial)</h3>
              <p>
                Quem utiliza a aplicação apenas para criar e organizar seus resumos continuará com a
                função 100% gratuita para sempre.
              </p>
            </div>
            <ul>
              <li>
                <CheckCircle aria-hidden="true" size={16} weight="fill" />
                Captura global de textos, imagens e tópicos por atalho
              </li>
              <li>
                <CheckCircle aria-hidden="true" size={16} weight="fill" />
                OCR local em português, pastas por matéria e busca sem acentos
              </li>
              <li>
                <CheckCircle aria-hidden="true" size={16} weight="fill" />
                Exportação limpa em Word (DOCX), PDF e arquivo portátil
              </li>
              <li>
                <CheckCircle aria-hidden="true" size={16} weight="fill" />
                Uso 100% offline em SQLite + código aberto auditável no GitHub
              </li>
            </ul>
          </article>

          <article className="rs-tier-card rs-tier-card--pro">
            <div className="rs-tier-head">
              <span className="rs-tier-label rs-tier-label--pro">
                Em breve · Mensal ou anual por preço simbólico
              </span>
              <h3>ResumoSelect Freemium Pro</h3>
              <p>
                Para quem deseja otimizar ainda mais a rotina de estudos com módulos avançados — e
                colaborar diretamente para sustentar a infraestrutura e criar ainda mais recursos.
              </p>
            </div>
            <ul>
              <li>
                <CheckCircle aria-hidden="true" size={16} weight="fill" />
                Tudo da versão gratuita incluído, sem perder nada
              </li>
              <li>
                <CheckCircle aria-hidden="true" size={16} weight="fill" />
                Estúdio Split View (PDF/Word lado a lado) + Extrator automático de grifos
              </li>
              <li>
                <CheckCircle aria-hidden="true" size={16} weight="fill" />
                Pomodoro com horas líquidas + Áudio Foco científico offline
              </li>
              <li>
                <CheckCircle aria-hidden="true" size={16} weight="fill" />
                Mentor de revisões espaçadas + Relatório semanal inteligente e muito mais por vir
              </li>
            </ul>
          </article>
        </div>

        <div className="rs-pro-showcase-head">
          <h3>O que vem na versão Freemium Pro — e como cada recurso ajuda nos seus estudos</h3>
          <p>
            Cada módulo foi desenhado pensando na rotina real de preparação para provas e concursos
            — e muito mais será criado junto com quem usa a ferramenta todos os dias.
          </p>
        </div>

        <div className="rs-pro-grid">
          {proFeatures.map((feature, index) => (
            <article
              key={feature.id}
              className="rs-pro-card"
              data-reveal=""
              style={{ '--reveal-delay': `${(index % 2) * 80}ms` } as React.CSSProperties}
            >
              <FeatureIllustration id={feature.id} />
              <div className="rs-pro-card-body">
                <div className="rs-pro-card-kicker">
                  <FeatureIcon id={feature.id} />
                  <span>{feature.badge}</span>
                </div>
                <h4>{feature.title}</h4>
                <p>{feature.summary}</p>
                <div className="rs-pro-example">
                  <strong>Exemplo na prática:</strong> {feature.studentExample}
                </div>
              </div>
            </article>
          ))}
        </div>

        <div className="rs-freemium-manifesto" data-reveal="">
          <div className="rs-freemium-manifesto-copy">
            <span className="rs-freemium-manifesto-kicker">De concurseiro para concurseiro</span>
            <h3>
              Para nós, estudar é motivo de orgulho e nos inspira a melhorar esta solução todos os
              dias.
            </h3>
            <p>
              Construímos o ResumoSelect de concurseiro para concurseiro — de servidor para quem
              sonha em atingir novos patamares através dos estudos. Quem quiser apenas fazer resumos
              sempre terá a ferramenta gratuita; quem desejar os recursos extras da versão Freemium
              Pro poderá colaborar com um valor simbólico mensal ou anual assim que lançarmos.
            </p>
          </div>
          <div className="rs-freemium-manifesto-actions">
            <a className="rs-btn-primary rs-btn-lg" href="#/criar-conta">
              <UserCircle aria-hidden="true" size={18} weight="duotone" />
              Criar conta gratuita e acompanhar o lançamento
              <ArrowRight aria-hidden="true" size={16} />
            </a>
            <a className="rs-btn-secondary rs-btn-lg" href="#apoiar">
              Colaborar via Pix agora
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}
