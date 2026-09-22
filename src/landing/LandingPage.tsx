import {
  ArrowsMerge,
  ArrowRight,
  Brain,
  CaretLeft,
  CaretRight,
  ClockCounterClockwise,
  CaretDown,
  Check,
  CreditCard,
  Crop,
  Crown,
  Database,
  FileDoc,
  FilePdf,
  ImageSquare,
  Keyboard,
  List,
  LockKey,
  MagnifyingGlass,
  MonitorArrowUp,
  MoonStars,
  Scan,
  ShieldCheck,
  SpeakerHigh,
  SquaresFour,
  Sparkle,
  TextT,
  WifiHigh,
  WindowsLogo,
  X,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import "@fontsource-variable/geist";

import {
  playImageCapturedSound,
  playTextCapturedSound,
  playTopicCapturedSound,
  playUndoSound,
} from "../lib/sounds";
import "./landing.css";
import "./sales-design.css";

gsap.registerPlugin(useGSAP);

const RELEASES_URL = `${window.location.origin}/obrigado`;

const navigation = [
  { label: "Como funciona", href: "#como-funciona" },
  { label: "Recursos", href: "#recursos" },
  { label: "Planos", href: "#preco" },
  { label: "Perguntas", href: "#perguntas" },
];

const resources = [
  {
    title: "Captura de texto",
    description: "Leve o trecho selecionado direto para o resumo.",
    icon: TextT,
  },
  {
    title: "Captura de imagem",
    description: "Recorte qualquer área visível da tela.",
    icon: ImageSquare,
  },
  {
    title: "OCR local",
    description: "Converta imagens em texto sem enviar o conteúdo.",
    icon: Scan,
  },
  {
    title: "Tópicos e blocos",
    description: "Estruture matérias extensas sem perder a ordem.",
    icon: SquaresFour,
  },
  {
    title: "Mesclar conteúdo",
    description: "Una blocos relacionados em uma ação clara.",
    icon: ArrowsMerge,
  },
  {
    title: "Busca instantânea",
    description: "Encontre termos em resumos longos rapidamente.",
    icon: MagnifyingGlass,
  },
  {
    title: "Edição de imagens",
    description: "Recorte, gire, redimensione e adicione legendas.",
    icon: Crop,
  },
  {
    title: "Formatação completa",
    description: "Use títulos, listas, cores e destaques.",
    icon: List,
  },
  {
    title: "Histórico de versões",
    description: "Compare alterações e restaure versões anteriores.",
    icon: ClockCounterClockwise,
  },
  {
    title: "Backups de recuperação",
    description: "Crie cópias automáticas na pasta Documentos.",
    icon: Database,
  },
  {
    title: "Tema claro e escuro",
    description: "Ajuste a leitura ao seu ambiente de estudo.",
    icon: MoonStars,
  },
  {
    title: "Word e PDF",
    description: "Exporte um material pronto para revisar ou imprimir.",
    icon: FileDoc,
  },
];

const faqs = [
  {
    question: "Criar o próprio resumo realmente ajuda a aprender?",
    answer:
      "Pode ajudar quando o aluno seleciona, reorganiza e explica as ideias com as próprias palavras. A evidência é mais forte para aprendizagem ativa, prática de recuperação e revisão distribuída; por isso o ResumoSelect facilita a construção do material, mas não promete aprovação automática.",
  },
  {
    question: "Para que servem os sons de captura?",
    answer:
      "Cada ação importante tem uma confirmação sonora curta. Ela informa que texto ou imagem entrou no resumo e ajuda a acompanhar o progresso sem desviar os olhos do material. Os sons são feedback de interface; podem ser pausados junto com os atalhos.",
  },
  {
    question: "A cobrança já está ativa?",
    answer:
      "O teste grátis começa no aplicativo, sem cartão. Depois, você pode escolher o plano mensal recorrente no cartão ou o anual com acesso por 12 meses.",
  },
  {
    question: "A renovação é automática?",
    answer:
      "No plano mensal, sim: R$ 19,90 são cobrados recorrente e mensalmente no cartão até o cancelamento. O plano anual custa R$ 159,90 em um único pagamento por 12 meses, sem renovação automática.",
  },
  {
    question: "Meus textos e imagens vão para a nuvem?",
    answer:
      "Não. Documentos, imagens, histórico e preferências ficam no seu computador. O serviço remoto recebe somente dados de conta, acesso, dispositivos e licenças.",
  },
  {
    question: "O ResumoSelect funciona sem internet?",
    answer:
      "O OCR e o trabalho com documentos são locais. Depois da verificação da licença, o aplicativo mantém uma licença offline assinada por até sete dias.",
  },
  {
    question: "Em quais sistemas posso instalar?",
    answer: "A versão atual foi desenvolvida para Windows 10 e Windows 11.",
  },
];

type HeroSlide = {
  src: string;
  alt: string;
  kicker: string;
  title: string;
  detail: string;
};

const heroSlides: HeroSlide[] = [
  {
    src: "/landing/resumoselect-constitucional.webp",
    alt: "Resumo real de Direito Constitucional criado no ResumoSelect, com editor, atalhos e blocos organizados",
    kicker: "Seu estudo, no controle",
    title: "Pare de copiar. Comece a construir.",
    detail: "Transforme o essencial em material de revisão.",
  },
  {
    src: "/landing/resumoselect-penal.webp",
    alt: "Área de trabalho real do ResumoSelect com texto, imagem, atalhos e exportação",
    kicker: "Capture sem trocar de janela",
    title: "Texto, imagem e OCR no mesmo fluxo.",
    detail: "O conteúdo entra no resumo enquanto você continua estudando.",
  },
  {
    src: "/landing/resumoselect-direito-civil.webp",
    alt: "Resumo real de Direito Civil criado no ResumoSelect, com imagem capturada, blocos editáveis e atalhos de organização",
    kicker: "Pronto para revisar",
    title: "Leve seu material para Word ou PDF.",
    detail: "Edite, organize e finalize no seu ritmo.",
  },
];

function safeHttpsUrl(value: string | undefined, fallback: string) {
  if (!value) return fallback;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : fallback;
  } catch {
    return fallback;
  }
}

function landingPurchaseUrl(
  planPurchaseUrl?: string,
  includePlanFallback = true,
) {
  const fallback = includePlanFallback
    ? safeHttpsUrl(
        import.meta.env.VITE_LANDING_PURCHASE_URL,
        safeHttpsUrl(
          import.meta.env.VITE_LANDING_ANNUAL_PURCHASE_URL,
          safeHttpsUrl(import.meta.env.VITE_LANDING_MONTHLY_PURCHASE_URL, ""),
        ),
      )
    : safeHttpsUrl(import.meta.env.VITE_LANDING_PURCHASE_URL, "");

  return safeHttpsUrl(planPurchaseUrl, fallback);
}

function LandingHeroCarousel() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [emblaRef, emblaApi] = useEmblaCarousel({
    align: "start",
    loop: true,
    skipSnaps: false,
  });
  const activeSlide = heroSlides[activeIndex];

  useEffect(() => {
    if (!emblaApi) return;

    const onSelect = () => setActiveIndex(emblaApi.selectedScrollSnap());
    onSelect();
    emblaApi.on("select", onSelect);
    emblaApi.on("reInit", onSelect);

    return () => {
      emblaApi.off("select", onSelect);
      emblaApi.off("reInit", onSelect);
    };
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi || isPaused) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motionQuery.matches) return;

    const intervalId = window.setInterval(() => {
      emblaApi.scrollNext();
    }, 5200);

    return () => window.clearInterval(intervalId);
  }, [emblaApi, isPaused]);

  const selectSlide = (index: number) => {
    const nextIndex = (index + heroSlides.length) % heroSlides.length;
    if (emblaApi) {
      emblaApi.scrollTo(nextIndex);
    } else {
      setActiveIndex(nextIndex);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      selectSlide(activeIndex + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      selectSlide(activeIndex - 1);
    }
  };

  return (
    <div
      className="landing-hero-carousel"
      role="region"
      aria-roledescription="carrossel"
      aria-label="Exemplos reais de resumos no ResumoSelect"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setIsPaused(false);
      }}
    >
      <div className="landing-carousel-viewport" ref={emblaRef}>
        <div className="landing-carousel-container">
          {heroSlides.map((slide, index) => (
            <article
              className={`landing-carousel-slide${index === activeIndex ? " is-active" : ""}`}
              key={slide.src}
              aria-hidden={index !== activeIndex}
              aria-roledescription="slide"
              aria-label={`${index + 1} de ${heroSlides.length}: ${slide.kicker}`}
            >
              <div className="landing-carousel-image-shell">
                <img
                  src={slide.src}
                  alt={index === activeIndex ? slide.alt : ""}
                  loading={index === 0 ? "eager" : "lazy"}
                />
              </div>
            </article>
          ))}
        </div>
        <span className="landing-carousel-status">
          <Scan aria-hidden="true" /> Captura local
        </span>
      </div>

      <div className="landing-carousel-live" aria-live="polite">
        <span>{activeSlide.kicker}</span>
        <strong>{activeSlide.title}</strong>
        <small>{activeSlide.detail}</small>
      </div>

      <div className="landing-carousel-toolbar">
        <div
          className="landing-carousel-progress"
          aria-label={`Exemplo ${activeIndex + 1} de ${heroSlides.length}`}
        >
          <span className="landing-carousel-progress-number">
            0{activeIndex + 1}
          </span>
          <div className="landing-carousel-progress-track" aria-hidden="true">
            {heroSlides.map((slide, index) => (
              <button
                className={`landing-carousel-dot${index === activeIndex ? " is-active" : ""}`}
                key={slide.src}
                type="button"
                aria-label={`Ver ${slide.kicker}`}
                aria-pressed={index === activeIndex}
                onClick={() => selectSlide(index)}
              />
            ))}
          </div>
          <span className="landing-carousel-progress-total">
            0{heroSlides.length}
          </span>
        </div>
        <div className="landing-carousel-controls">
          <button
            type="button"
            aria-label="Exemplo anterior"
            onClick={() => selectSlide(activeIndex - 1)}
          >
            <CaretLeft aria-hidden="true" weight="bold" />
          </button>
          <button
            type="button"
            aria-label="Exemplo seguinte"
            onClick={() => selectSlide(activeIndex + 1)}
          >
            <CaretRight aria-hidden="true" weight="bold" />
          </button>
        </div>
      </div>
    </div>
  );
}

type TestimonialCard = {
  category: string;
  title: string;
  body: string;
};

const testimonialCards: TestimonialCard[] = [
  {
    category: "Organização de leituras extensas",
    title: "Transforme marcações soltas em uma sequência de revisão.",
    body: "Capture os trechos importantes enquanto lê, agrupe conceitos relacionados e retome o material com uma ordem que faça sentido para a sua rotina.",
  },
  {
    category: "Revisão antes da prova",
    title: "Reúna teoria, exemplos e pontos de atenção no mesmo resumo.",
    body: "Alterne entre textos e imagens sem perder a ordem da pesquisa. Ao final, exporte um material único para revisar com mais clareza.",
  },
  {
    category: "Doutrina, lei e observações",
    title: "Mantenha fontes diferentes dentro do mesmo fluxo de estudo.",
    body: "Separe fundamentos, exemplos e suas próprias observações em blocos curtos. A busca ajuda a reencontrar o conceito quando chegar a hora de revisar.",
  },
  {
    category: "Resumos por tópico",
    title: "Divida uma matéria grande em partes que cabem na revisão.",
    body: "Use tópicos para separar teoria, exercícios e dúvidas. Assim, cada sessão começa de um ponto claro e o conteúdo continua conectado.",
  },
  {
    category: "Reorganização sem medo",
    title: "Teste uma nova estrutura e preserve suas versões anteriores.",
    body: "Compare alterações, reorganize blocos e mantenha um backup antes de fechar o material. O histórico acompanha o caminho da sua pesquisa.",
  },
];

function LandingTestimonialsCarousel() {
  const [emblaRef, emblaApi] = useEmblaCarousel({
    align: "start",
    containScroll: "trimSnaps",
    loop: false,
  });
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!emblaApi) return;

    const onSelect = () => setActiveIndex(emblaApi.selectedScrollSnap());
    onSelect();
    emblaApi.on("select", onSelect);
    emblaApi.on("reInit", onSelect);

    return () => {
      emblaApi.off("select", onSelect);
      emblaApi.off("reInit", onSelect);
    };
  }, [emblaApi]);

  const selectTestimonial = (index: number) => {
    emblaApi?.scrollTo(index);
  };

  const handleTestimonialKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>,
  ) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      emblaApi?.scrollNext();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      emblaApi?.scrollPrev();
    }
  };

  return (
    <div
      className="landing-testimonials-carousel"
      role="region"
      aria-roledescription="carrossel"
      aria-label="Exemplos de uso por rotina de estudo"
      tabIndex={0}
      onKeyDown={handleTestimonialKeyDown}
    >
      <div className="landing-testimonials-viewport" ref={emblaRef}>
        <div className="landing-testimonials-container">
          {testimonialCards.map((testimonial, index) => (
            <article
              className="landing-testimonial-slide"
              key={testimonial.category}
              aria-label={`${index + 1} de ${testimonialCards.length}: ${testimonial.category}`}
            >
              <div className="landing-testimonial-card">
                <div className="landing-testimonial-card-topline">
                  <span>EXEMPLO DE USO</span>
                  <span>0{index + 1}</span>
                </div>
                <h3>{testimonial.title}</h3>
                <p>{testimonial.body}</p>
                <footer>
                  <span
                    className="landing-testimonial-avatar"
                    aria-hidden="true"
                  >
                    RS
                  </span>
                  <span>
                    <strong>{testimonial.category}</strong>
                    <small>Fluxo possível no ResumoSelect</small>
                  </span>
                </footer>
              </div>
            </article>
          ))}
        </div>
      </div>
      <div className="landing-testimonials-toolbar">
        <div
          className="landing-testimonials-dots"
          aria-label={`Cartão ${activeIndex + 1} de ${testimonialCards.length}`}
        >
          {testimonialCards.map((testimonial, index) => (
            <button
              className={`landing-testimonials-dot${index === activeIndex ? " is-active" : ""}`}
              key={testimonial.category}
              type="button"
              aria-label={`Ver cartão ${index + 1}`}
              aria-current={index === activeIndex ? "true" : undefined}
              onClick={() => selectTestimonial(index)}
            />
          ))}
        </div>
        <div className="landing-testimonials-controls">
          <button
            type="button"
            aria-label="Exemplo anterior"
            onClick={() => emblaApi?.scrollPrev()}
          >
            <CaretLeft aria-hidden="true" weight="bold" />
          </button>
          <button
            type="button"
            aria-label="Próximo exemplo"
            onClick={() => emblaApi?.scrollNext()}
          >
            <CaretRight aria-hidden="true" weight="bold" />
          </button>
        </div>
      </div>
    </div>
  );
}

function CommercialLink({
  className = "",
  children,
  purchaseUrl: planPurchaseUrl,
  isPlanLink = false,
  portalPath,
  plan,
}: {
  className?: string;
  children: React.ReactNode;
  purchaseUrl?: string;
  isPlanLink?: boolean;
  portalPath?: string;
  plan?: "monthly" | "annual";
}) {
  const purchaseUrl = landingPurchaseUrl(planPurchaseUrl, !isPlanLink);
  const downloadUrl = safeHttpsUrl(
    import.meta.env.VITE_LANDING_DOWNLOAD_URL,
    RELEASES_URL,
  );
  const portalUrl = portalPath
    ? `${window.location.origin}/#/${portalPath.replace(/^\//u, "")}`
    : "";
  const href =
    portalUrl ||
    purchaseUrl ||
    (isPlanLink
      ? `${window.location.origin}/#/entrar?next=assinar&plan=${plan ?? "annual"}`
      : downloadUrl);
  const internal =
    href.startsWith("#/") || href.startsWith(`${window.location.origin}/#`);

  return (
    <a
      className={className}
      href={href}
      {...(internal ? {} : { rel: "noreferrer", target: "_blank" })}
    >
      {children}
    </a>
  );
}

export function LandingPage() {
  const rootRef = useRef<HTMLElement | null>(null);
  useGSAP(() => {
    if (typeof window.matchMedia !== "function" || typeof IntersectionObserver === "undefined") return;
    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();
    media.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", () => {
      gsap.from(".landing-product-shot", {
        scale: 0.96,
        ease: "none",
        scrollTrigger: { trigger: ".landing-product-shot", start: "top 95%", end: "top 35%", scrub: 0.6 },
      });
      gsap.from(".landing-system-card", {
        y: 36,
        stagger: 0.15,
        ease: "none",
        scrollTrigger: { trigger: ".landing-system-showcase", start: "top 90%", end: "top 50%", scrub: 0.6 },
      });
    });
    return () => media.revert();
  }, { scope: rootRef });
  const [menuOpen, setMenuOpen] = useState(false);
  const purchaseEnabled = useMemo(() => Boolean(landingPurchaseUrl()), []);
  const monthlyPurchaseEnabled = useMemo(
    () =>
      Boolean(
        landingPurchaseUrl(
          import.meta.env.VITE_LANDING_MONTHLY_PURCHASE_URL,
          false,
        ),
      ),
    [],
  );
  const annualPurchaseEnabled = useMemo(
    () =>
      Boolean(
        landingPurchaseUrl(
          import.meta.env.VITE_LANDING_ANNUAL_PURCHASE_URL,
          false,
        ),
      ),
    [],
  );
  const billingAnswer = purchaseEnabled
    ? "A assinatura está disponível depois dos 7 dias gratuitos: mensal por R$ 19,90/mês, com cobrança recorrente no cartão, ou anual por R$ 159,90 em pagamento único por 12 meses, com opção de parcelamento em até 12x no cartão."
    : "O teste grátis começa no aplicativo, sem cartão. Depois, escolha o plano mensal ou anual na sua conta.";

  const playFeedback = async (kind: "text" | "image" | "topic" | "undo") => {
    if (kind === "text") await playTextCapturedSound();
    else if (kind === "image") await playImageCapturedSound();
    else if (kind === "topic") await playTopicCapturedSound();
    else await playUndoSound();
  };

  useEffect(() => {
    document.documentElement.classList.add("landing-document");
    return () => document.documentElement.classList.remove("landing-document");
  }, []);

  return (
    <main ref={rootRef} className="landing-root">
      <a className="landing-skip-link" href="#inicio">
        Ir para o conteúdo
      </a>
      <header className="landing-nav-shell">
        <nav className="landing-nav" aria-label="Navegação principal">
          <a
            className="landing-brand"
            href="#inicio"
            aria-label="ResumoSelect, início"
          >
            <img src="/app-icon.png" alt="" width="42" height="42" />
            <span>
              <strong>ResumoSelect</strong>
              <small>Captura inteligente</small>
            </span>
          </a>

          <div className={`landing-nav-links${menuOpen ? " is-open" : ""}`}>
            {navigation.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
              >
                {item.label}
              </a>
            ))}
          </div>

          <CommercialLink
            className="landing-button landing-button-small landing-nav-cta"
            portalPath="criar-conta"
          >
            <WindowsLogo aria-hidden="true" weight="fill" />
            Começar grátis
          </CommercialLink>

          <button
            className="landing-menu-button"
            type="button"
            aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((current) => !current)}
          >
            {menuOpen ? <X aria-hidden="true" /> : <List aria-hidden="true" />}
          </button>
        </nav>
      </header>

      <section id="inicio" className="landing-hero">
        <div className="landing-hero-copy" data-reveal>
          <span className="landing-eyebrow">Seu próximo jeito de estudar</span>
          <h1>Menos copiar e colar.<br /><span>Mais tempo para aprender.</span></h1>
          <p>
            Transforme trechos de PDFs, sites e aulas em um resumo seu.
            Capture com um atalho, organize as ideias e exporte para Word ou PDF.
          </p>
          <div className="landing-actions">
            <CommercialLink className="landing-button landing-button-primary" portalPath="criar-conta">
              Começar teste grátis
              <ArrowRight aria-hidden="true" weight="bold" />
            </CommercialLink>
            <a
              className="landing-button landing-button-secondary"
              href="#como-funciona"
            >
              Ver como funciona <ArrowRight aria-hidden="true" />
            </a>
          </div>
          <small className="landing-hero-note">
            7 dias grátis · Sem cartão · Para Windows 10 e 11
          </small>
        </div>

        <figure className="landing-product-shot" data-reveal>
          <figcaption className="sales-product-caption"><span><span className="sales-live-dot" />ResumoSelect em ação</span><span>Seu material. Organizado por você.</span></figcaption>
          <LandingHeroCarousel />
        </figure>
      </section>

      <section
        className="landing-fact-strip"
        aria-label="Características principais"
        data-reveal
      >
        <span>
          <Sparkle aria-hidden="true" />7 dias grátis
        </span>
        <span>
          <MonitorArrowUp aria-hidden="true" />
          Windows 10 e 11
        </span>
        <span>
          <Scan aria-hidden="true" />
          OCR local
        </span>
        <span>
          <LockKey aria-hidden="true" />
          Conteúdo privado
        </span>
      </section>

      <section id="metodo" className="landing-section landing-method">
        <div className="landing-method-intro" data-reveal>
          <span className="landing-eyebrow">
            O método por trás da ferramenta
          </span>
          <h2>Selecione o essencial.<br />Construa o seu conhecimento.</h2>
          <p>
            Quando você produz o próprio resumo, precisa decidir o que é
            central, relacionar ideias e criar uma estrutura que faça sentido
            para você. Isso transforma leitura passiva em elaboração ativa.
          </p>
        </div>
        <div className="landing-method-grid">
          <article data-reveal>
            <span>01</span>
            <Brain aria-hidden="true" />
            <h3>Geração ativa</h3>
            <p>
              Escrever uma síntese pode favorecer o processamento generativo —
              especialmente quando você seleciona e reorganiza, em vez de apenas
              transcrever.
            </p>
          </article>
          <article data-reveal>
            <span>02</span>
            <MagnifyingGlass aria-hidden="true" />
            <h3>Atenção ao essencial</h3>
            <p>
              Resumos de melhor qualidade estão associados a uma leitura mais
              seletiva das partes relevantes do texto.
            </p>
          </article>
          <article data-reveal>
            <span>03</span>
            <ClockCounterClockwise aria-hidden="true" />
            <h3>Recuperação e revisão</h3>
            <p>
              Use o resumo que você criou para tentar recordar, testar-se e
              revisar ao longo do tempo — estratégias com evidência mais robusta
              para retenção.
            </p>
          </article>
        </div>
        <div className="landing-evidence" data-reveal>
          <strong>Base científica, sem promessa fácil.</strong>
          <p>
            O ResumoSelect apoia um processo de estudo ativo. Resultados
            dependem da qualidade do resumo, da prática de recuperação, da
            revisão distribuída e do esforço do estudante.
          </p>
          <div>
            <a
              href="https://pubmed.ncbi.nlm.nih.gov/39286556/"
              target="_blank"
              rel="noreferrer"
            >
              Lawson & Mayer, 2024
            </a>
            <a
              href="https://pubmed.ncbi.nlm.nih.gov/9878205/"
              target="_blank"
              rel="noreferrer"
            >
              Slotte & Lonka, 1999
            </a>
            <a
              href="https://pubmed.ncbi.nlm.nih.gov/23746156/"
              target="_blank"
              rel="noreferrer"
            >
              Larsen et al., 2013
            </a>
            <a
              href="https://pubmed.ncbi.nlm.nih.gov/26173288/"
              target="_blank"
              rel="noreferrer"
            >
              Dunlosky et al., 2013
            </a>
          </div>
        </div>
      </section>

      <section className="landing-sound-section">
        <div className="landing-sound-copy" data-reveal>
          <span className="landing-eyebrow">
            Feedback que acompanha o ritmo
          </span>
          <h2>Ouça cada ação ser confirmada.</h2>
          <p>
            O ResumoSelect usa quatro confirmações sonoras curtas para você
            manter os olhos no material e saber que a ação terminou.
          </p>
          <div
            className="landing-sound-key"
            aria-label="Sons disponíveis no aplicativo"
          >
            <div>
              <TextT aria-hidden="true" />
              <span>
                <strong>Capturar texto</strong>
                <small>dois toques curtos de confirmação</small>
              </span>
            </div>
            <div>
              <SquaresFour aria-hidden="true" />
              <span>
                <strong>Abrir novo tópico</strong>
                <small>três tons ascendentes</small>
              </span>
            </div>
            <div>
              <ImageSquare aria-hidden="true" />
              <span>
                <strong>Capturar imagem</strong>
                <small>estalo rápido com tom agudo</small>
              </span>
            </div>
            <div>
              <ClockCounterClockwise aria-hidden="true" />
              <span>
                <strong>Desfazer última captura</strong>
                <small>tom grave em queda</small>
              </span>
            </div>
          </div>
          <p>
            São sinais de interface, não uma promessa de memória ou desempenho
            acadêmico. O objetivo é confirmar o estado da ação sem interromper o
            estudo.
          </p>
          <a
            href="https://doi.org/10.1207/s15327051hci0202_3"
            target="_blank"
            rel="noreferrer"
          >
            Conheça a base sobre ícones auditivos
          </a>
        </div>
        <div className="landing-sound-console" data-reveal>
          <div className="landing-sound-wave" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
          <strong>Experimente as confirmações</strong>
          <span>Volume discreto. Resposta imediata.</span>
          <button type="button" onClick={() => void playFeedback("text")}>
            <TextT aria-hidden="true" />
            <span>
              Capturar texto<small>dois toques curtos</small>
            </span>
            <SpeakerHigh aria-hidden="true" />
          </button>
          <button type="button" onClick={() => void playFeedback("topic")}>
            <SquaresFour aria-hidden="true" />
            <span>
              Abrir novo tópico<small>três tons ascendentes</small>
            </span>
            <SpeakerHigh aria-hidden="true" />
          </button>
          <button type="button" onClick={() => void playFeedback("image")}>
            <ImageSquare aria-hidden="true" />
            <span>
              Capturar imagem<small>estalo + tom agudo</small>
            </span>
            <SpeakerHigh aria-hidden="true" />
          </button>
          <button type="button" onClick={() => void playFeedback("undo")}>
            <ClockCounterClockwise aria-hidden="true" />
            <span>
              Desfazer última captura<small>tom grave em queda</small>
            </span>
            <SpeakerHigh aria-hidden="true" />
          </button>
        </div>
      </section>

      <section id="como-funciona" className="landing-section landing-app-tour">
        <header className="landing-app-tour-heading" data-reveal>
          <span className="landing-eyebrow">O aplicativo em uso</span>
          <h2>Capture, organize e finalize na mesma área de trabalho.</h2>
          <p>
            O fluxo acontece na interface real do ResumoSelect. Você acompanha
            os blocos crescerem, reorganiza o conteúdo e exporta quando estiver
            pronto.
          </p>
        </header>

        <div className="landing-app-tour-panel" data-reveal>
          <figure className="landing-app-tour-product">
            <img
              src="/landing/resumoselect-penal.webp"
              alt="Área de trabalho real do ResumoSelect com atalhos, imagem capturada, blocos editáveis e opções de exportação"
              width="1787"
              height="977"
              loading="lazy"
            />
            <figcaption>
              <span>Interface real</span> Resumo de Direito Penal em construção
            </figcaption>
          </figure>

          <div className="landing-app-tour-details">
            <article>
              <span>01</span>
              <Scan aria-hidden="true" />
              <div>
                <strong>Capture sem trocar de janela</strong>
                <p>
                  Use Alt + A para texto e Alt + S para qualquer área visível da
                  tela.
                </p>
              </div>
            </article>
            <article>
              <span>02</span>
              <ArrowsMerge aria-hidden="true" />
              <div>
                <strong>Organize blocos e tópicos</strong>
                <p>
                  Mova, edite e use “Mesclar acima” para reunir ideias
                  relacionadas.
                </p>
              </div>
            </article>
            <article>
              <span>03</span>
              <FileDoc aria-hidden="true" />
              <div>
                <strong>Finalize em DOCX ou PDF</strong>
                <p>
                  Revise o material no próprio editor e exporte no formato que
                  preferir.
                </p>
              </div>
            </article>
            <article>
              <span>04</span>
              <Brain aria-hidden="true" />
              <div>
                <strong>Revise sempre o seu próprio resumo</strong>
                <p>
                  Crie seu material de forma fácil e intuitiva e tenha uma base
                  realmente sua para revisar quando precisar.
                </p>
              </div>
            </article>
            <div
              className="landing-app-tour-actions"
              aria-label="Recursos visíveis na interface"
            >
              <span>
                <TextT aria-hidden="true" />
                Texto
              </span>
              <span>
                <ImageSquare aria-hidden="true" />
                Imagem
              </span>
              <span>
                <SquaresFour aria-hidden="true" />
                Tópicos
              </span>
              <span>
                <FilePdf aria-hidden="true" />
                PDF
              </span>
            </div>
          </div>
        </div>
      </section>

      <section
        id="depoimentos"
        className="landing-section landing-testimonials"
      >
        <div className="landing-testimonials-intro" data-reveal>
          <span className="landing-eyebrow">
            Fluxos possíveis no aplicativo
          </span>
          <h2>Exemplos de uso por rotina de estudo</h2>
          <p>
            Veja formas práticas de incorporar o ResumoSelect à rotina de
            estudo. Os cards descrevem situações de uso do aplicativo, sem
            atribuí-las a pessoas específicas.
          </p>
          <a
            className="landing-button landing-button-secondary"
            href="mailto:felipecabraw@gmail.com?subject=Relato%20real%20sobre%20o%20ResumoSelect"
          >
            Testou? Envie um relato real{" "}
            <ArrowRight aria-hidden="true" weight="bold" />
          </a>
        </div>
        <LandingTestimonialsCarousel />
      </section>

      <section id="recursos" className="landing-section landing-features">
        <div className="landing-section-heading" data-reveal>
          <h2>Menos troca de janela. Mais conteúdo organizado.</h2>
          <p>
            As ferramentas centrais trabalham juntas para manter o estudo em
            movimento.
          </p>
        </div>

        <div className="landing-bento">
          <article
            className="landing-feature landing-feature-shortcuts"
            data-reveal
          >
            <Keyboard aria-hidden="true" />
            <h3>Capture pelo teclado</h3>
            <p>
              Texto, imagem, novo tópico e desfazer ficam a um atalho de
              distância.
            </p>
            <div className="landing-key-grid" aria-label="Atalhos padrão">
              <div className="landing-shortcut-row">
                <div className="landing-shortcut-keys" aria-label="Alt mais A">
                  <kbd>Alt</kbd>
                  <span aria-hidden="true">+</span>
                  <kbd>A</kbd>
                </div>
                <div className="landing-shortcut-action">
                  <TextT aria-hidden="true" />
                  <span>
                    <strong>Texto</strong>
                    <small>capturar seleção</small>
                  </span>
                </div>
              </div>
              <div className="landing-shortcut-row">
                <div className="landing-shortcut-keys" aria-label="Alt mais S">
                  <kbd>Alt</kbd>
                  <span aria-hidden="true">+</span>
                  <kbd>S</kbd>
                </div>
                <div className="landing-shortcut-action">
                  <ImageSquare aria-hidden="true" />
                  <span>
                    <strong>Imagem</strong>
                    <small>capturar área da tela</small>
                  </span>
                </div>
              </div>
              <div className="landing-shortcut-row">
                <div className="landing-shortcut-keys" aria-label="Alt mais Q">
                  <kbd>Alt</kbd>
                  <span aria-hidden="true">+</span>
                  <kbd>Q</kbd>
                </div>
                <div className="landing-shortcut-action">
                  <SquaresFour aria-hidden="true" />
                  <span>
                    <strong>Novo tópico</strong>
                    <small>abrir sequência</small>
                  </span>
                </div>
              </div>
              <div className="landing-shortcut-row">
                <div className="landing-shortcut-keys" aria-label="Alt mais Z">
                  <kbd>Alt</kbd>
                  <span aria-hidden="true">+</span>
                  <kbd>Z</kbd>
                </div>
                <div className="landing-shortcut-action">
                  <ClockCounterClockwise aria-hidden="true" />
                  <span>
                    <strong>Desfazer</strong>
                    <small>voltar última ação</small>
                  </span>
                </div>
              </div>
            </div>
          </article>

          <article
            className="landing-feature landing-feature-workspace"
            data-reveal
          >
            <div className="landing-workspace-map" aria-hidden="true">
              <span>Texto</span>
              <span>Imagem</span>
              <span>Tópico</span>
              <i />
              <i />
              <i />
              <strong>Resumo em andamento</strong>
            </div>
            <div>
              <ImageSquare aria-hidden="true" />
              <h3>Texto e imagem no mesmo fluxo</h3>
              <p>
                Recorte, gire, redimensione, adicione legenda e reconheça texto
                com OCR.
              </p>
            </div>
          </article>

          <article
            className="landing-feature landing-feature-local"
            data-reveal
          >
            <ShieldCheck aria-hidden="true" />
            <h3>OCR realmente local</h3>
            <p>As imagens não são enviadas a servidores para reconhecimento.</p>
          </article>

          <article
            className="landing-feature landing-feature-export"
            data-reveal
          >
            <div className="landing-export-icons" aria-hidden="true">
              <FileDoc />
              <FilePdf />
            </div>
            <h3>Finalize no formato certo</h3>
            <p>
              Salve em DOCX editável ou PDF diagramado, com tópicos, listas e
              imagens.
            </p>
          </article>
        </div>

        <div className="landing-resource-grid" data-reveal>
          {resources.map((resource) => {
            const Icon = resource.icon;
            return (
              <article key={resource.title}>
                <Icon aria-hidden="true" />
                <div>
                  <strong>{resource.title}</strong>
                  <span>{resource.description}</span>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section
        id="produto-real"
        className="landing-section landing-real-product"
      >
        <div className="landing-section-heading" data-reveal>
          <span className="landing-eyebrow">Por dentro do fluxo</span>
          <h2>Os detalhes que fazem seu estudo fluir.</h2>
          <p>
            Cada etapa foi pensada para reduzir esforço operacional e deixar
            mais energia para compreender, organizar e revisar.
          </p>
        </div>
        <div className="landing-system-showcase" data-reveal>
          <article className="landing-system-card landing-system-ocr">
            <span>
              <Scan aria-hidden="true" />
              OCR local
            </span>
            <div aria-hidden="true">
              <i>Imagem</i>
              <ArrowRight />
              <i>Texto editável</i>
            </div>
            <p>
              Reconhecimento no computador, sem enviar o conteúdo para
              servidores.
            </p>
          </article>
          <article className="landing-system-card landing-system-history">
            <span>
              <ClockCounterClockwise aria-hidden="true" />
              Histórico de versões
            </span>
            <div aria-hidden="true">
              <i />
              <i />
              <i />
              <b>Restaurar</b>
            </div>
            <p>
              Volte a versões anteriores enquanto experimenta novas estruturas.
            </p>
          </article>
          <article className="landing-system-card landing-system-theme">
            <span>
              <MoonStars aria-hidden="true" />
              Conforto visual
            </span>
            <div aria-hidden="true">
              <i>Claro</i>
              <b />
              <i>Escuro</i>
            </div>
            <p>Escolha o tema que combina com seu ambiente e sua rotina.</p>
          </article>
        </div>
      </section>

      <section
        id="privacidade"
        className="landing-section landing-privacy"
        data-reveal
      >
        <div className="landing-privacy-intro">
          <span className="landing-eyebrow">Privacidade por arquitetura</span>
          <h2>Seu resumo fica no seu computador.</h2>
          <p>
            O aplicativo foi construído para trabalhar localmente com documentos
            que podem ser confidenciais.
          </p>
        </div>
        <div className="landing-privacy-points">
          <div>
            <LockKey aria-hidden="true" />
            <strong>Conteúdo local</strong>
            <span>
              Textos, imagens, histórico e preferências ficam no Windows.
            </span>
          </div>
          <div>
            <ShieldCheck aria-hidden="true" />
            <strong>Conta mínima</strong>
            <span>
              O serviço remoto recebe somente dados de acesso, licença e
              dispositivos.
            </span>
          </div>
          <div>
            <MonitorArrowUp aria-hidden="true" />
            <strong>Backups de recuperação</strong>
            <span>
              Cópias automáticas ficam na pasta Documentos para sobreviver a
              atualizações.
            </span>
          </div>
        </div>
      </section>

      <section id="preco" className="landing-section landing-pricing">
        <div className="landing-pricing-copy" data-reveal>
          <span className="landing-eyebrow landing-eyebrow-brand">
            <img src="/app-icon.png" alt="" width="18" height="18" />
            Assinatura ResumoSelect Pro
          </span>
          <h2>Comece grátis.<br />Escolha seu ritmo.</h2>
          <p>
            Use tudo por 7 dias. Depois, escolha a flexibilidade da cobrança
            mensal ou economize R$ 78,90 no pagamento único de 12 meses.
          </p>
          <div className="landing-launch-note">
            <span className="landing-launch-number">7</span>
            <div>
              <strong>dias completos sem pagar</strong>
              <span>
                Sem cartão para começar. Você decide o plano somente depois do
                teste.
              </span>
            </div>
          </div>
          <div className="landing-payment-assurance">
            <CreditCard aria-hidden="true" />
            <span>
              <strong>
                {purchaseEnabled
                  ? "Checkout seguro Mercado Pago"
                  : "Checkout disponível no aplicativo"}
              </strong>
              {purchaseEnabled
                ? "Pagamento processado fora do ResumoSelect."
                : "Crie sua conta e escolha seu plano depois dos 7 dias gratuitos."}
            </span>
          </div>
        </div>

        <div className="landing-plan-grid" data-reveal>
          <article className="landing-price-panel">
            <span className="landing-plan-label">Flexibilidade</span>
            <div className="landing-price">
              <span>Plano mensal</span>
              <strong>
                <small>R$</small> 19,90
              </strong>
              <small>R$ 19,90/mês · cobrança recorrente no cartão</small>
            </div>
            <div className="landing-price-benefits">
              <span>
                <Check aria-hidden="true" weight="bold" />7 dias gratuitos para
                começar
              </span>
              <span>
                <Check aria-hidden="true" weight="bold" />
                Ativação em até 2 dispositivos
              </span>
              <span>
                <Check aria-hidden="true" weight="bold" />
                Licença offline por até 7 dias
              </span>
              <span>
                <Check aria-hidden="true" weight="bold" />
                Atualizações incluídas
              </span>
            </div>
            <CommercialLink
              className="landing-button landing-button-secondary landing-price-button"
              purchaseUrl={import.meta.env.VITE_LANDING_MONTHLY_PURCHASE_URL}
              isPlanLink
              plan="monthly"
            >
              {monthlyPurchaseEnabled
                ? "Assinar plano mensal"
                : "Começar 7 dias grátis"}
              <ArrowRight aria-hidden="true" weight="bold" />
            </CommercialLink>
            <small className="landing-price-footnote">
              {monthlyPurchaseEnabled
                ? "Renovação mensal no cartão até você cancelar."
                : "Crie sua conta agora e escolha o plano depois."}
            </small>
          </article>

          <article className="landing-price-panel landing-price-panel-featured">
            <div className="landing-plan-badge">
              <Crown aria-hidden="true" weight="fill" />
              <span>
                <strong>Melhor escolha</strong>
                <small>Maior economia</small>
              </span>
            </div>
            <span className="landing-saving-flag">Economize 33%</span>
            <div className="landing-price">
              <span>Plano anual</span>
              <strong>
                <small>R$</small> 159,90
              </strong>
              <small>por 12 meses de acesso</small>
              <b>equivale a R$ 13,33 por mês</b>
              <em>ou em até 12x no cartão</em>
            </div>
            <div className="landing-price-benefits">
              <span>
                <Check aria-hidden="true" weight="bold" />
                Economize R$ 78,90 no ano
              </span>
              <span>
                <Check aria-hidden="true" weight="bold" />
                Ativação em até 2 dispositivos
              </span>
              <span>
                <Check aria-hidden="true" weight="bold" />
                Licença offline por até 7 dias
              </span>
              <span>
                <Check aria-hidden="true" weight="bold" />
                Atualizações incluídas
              </span>
            </div>
            <CommercialLink
              className="landing-button landing-button-primary landing-price-button"
              purchaseUrl={import.meta.env.VITE_LANDING_ANNUAL_PURCHASE_URL}
              isPlanLink
              plan="annual"
            >
              {annualPurchaseEnabled
                ? "Assinar plano anual"
                : "Começar 7 dias grátis"}
              <ArrowRight aria-hidden="true" weight="bold" />
            </CommercialLink>
            <small className="landing-price-footnote">
              {annualPurchaseEnabled
                ? "Pagamento único, sem renovação automática."
                : "Crie sua conta agora e escolha o plano depois."}
            </small>
          </article>
        </div>
      </section>

      <section id="perguntas" className="landing-section landing-faq">
        <div className="landing-section-heading" data-reveal>
          <h2>Perguntas antes de instalar.</h2>
          <p>O essencial sobre acesso, privacidade e compatibilidade.</p>
          <figure className="landing-faq-student">
            <img
              src="/landing/estudante-resumo-concluido.webp"
              alt="Estudante satisfeito revisando o próprio resumo organizado"
              width="1280"
              height="854"
              loading="lazy"
            />
            <figcaption>
              <strong>Seu material. Seu ritmo.</strong>
              <span>Mais segurança para revisar o que você construiu.</span>
            </figcaption>
          </figure>
        </div>
        <div className="landing-faq-list" data-reveal>
          {faqs.map((faq) => (
            <details key={faq.question}>
              <summary>
                <span>{faq.question}</span>
                <CaretDown aria-hidden="true" />
              </summary>
              <p>
                {faq.question === "A cobrança já está ativa?"
                  ? billingAnswer
                  : faq.answer}
              </p>
            </details>
          ))}
        </div>
      </section>

      <section className="landing-final-cta" data-reveal>
        <div className="landing-final-copy">
          <span className="landing-eyebrow">
            Sua próxima revisão começa agora
          </span>
          <h2>O conteúdo é seu. O resumo também deve ser.</h2>
          <p>
            Instale no Windows, use todos os recursos por 7 dias e transforme o
            material aberto na tela em conhecimento organizado.
          </p>
          <div
            className="landing-system-requirements"
            aria-label="Requisitos do sistema"
          >
            <span>
              <WindowsLogo aria-hidden="true" weight="fill" />
              <strong>Windows 10 ou 11</strong>
              <small>Computador com arquitetura x64</small>
            </span>
            <span>
              <WifiHigh aria-hidden="true" />
              <strong>Conexão para ativação</strong>
              <small>Conta, licença, pagamentos e atualizações</small>
            </span>
            <span>
              <LockKey aria-hidden="true" />
              <strong>Documentos locais</strong>
              <small>Seus resumos permanecem no computador</small>
            </span>
          </div>
        </div>
        <div className="landing-final-download">
          <svg
            aria-hidden="true"
            className="landing-windows-mark"
            viewBox="0 0 88 88"
          >
            <path fill="#f25022" d="M0 12.2 38 7.1v34.3H0V12.2Z" />
            <path fill="#7fba00" d="M42 6.6 88 0v41.4H42V6.6Z" />
            <path fill="#00a4ef" d="M0 46.6h38V81L0 75.9V46.6Z" />
            <path fill="#ffb900" d="M42 46.6h46V88L42 81.4V46.6Z" />
          </svg>
          <span className="landing-download-kicker">
            Aplicativo para Windows
          </span>
          <strong>Pronto para criar seu próprio material?</strong>
          <small>Instalação rápida · 7 dias grátis · Sem cartão</small>
          <CommercialLink className="landing-button landing-button-primary" portalPath="criar-conta">
            <span>Começar teste grátis<small>Windows 10/11 · x64</small></span>
            <ArrowRight aria-hidden="true" weight="bold" />
          </CommercialLink>
          <small className="landing-download-note">
            Crie sua conta e baixe a versão oficial do ResumoSelect.
          </small>
        </div>
      </section>

      <footer className="landing-footer">
        <a
          className="landing-brand"
          href="#inicio"
          aria-label="ResumoSelect, início"
        >
          <img
            src="/app-icon.png"
            alt=""
            width="38"
            height="38"
            loading="lazy"
          />
          <span>
            <strong>ResumoSelect</strong>
            <small>Desenvolvido por @felipecabraw</small>
          </span>
        </a>
        <div className="landing-footer-links">
          <a href="/privacidade">Privacidade</a>
          <a href="/termos">Termos de Uso</a>
          <a href="#perguntas">Perguntas</a>
          <a href="mailto:felipecabraw@gmail.com">Suporte</a>
        </div>
        <small>Aplicativo para Windows. Todos os direitos reservados.</small>
        <div className="landing-footer-cookie">
          <span>Este site utiliza cookies.</span>
          <button type="button" data-cookie-preferences>
            Configurar cookies
          </button>
        </div>
      </footer>
      <aside
        className="landing-mobile-cta"
        aria-label="Comece com o ResumoSelect"
      >
        <CommercialLink className="landing-button landing-button-primary" portalPath="criar-conta">
          Começar 7 dias grátis <ArrowRight aria-hidden="true" />
        </CommercialLink>
      </aside>
    </main>
  );
}
