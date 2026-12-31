import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowSquareOut,
  Bell,
  ChartBar,
  ChatCircleText,
  Check,
  CheckCircle,
  Copy,
  CreditCard,
  Crown,
  DownloadSimple,
  EnvelopeSimple,
  GithubLogo,
  Heart,
  InstagramLogo,
  LockKey,
  LockSimple,
  LockSimpleOpen,
  PaperPlaneTilt,
  Question,
  ShieldCheck,
  SignOut,
  Sparkle,
  UserCircle,
  XLogo,
} from '@phosphor-icons/react'

import { LandingPage } from '../landing/LandingPage'
import {
  ANNOUNCEMENT_CATEGORY_LABELS,
  BUILTIN_RELEASE_ANNOUNCEMENTS,
  checkIsCreatorAdmin,
  fetchPublishedAnnouncements,
  mergeAnnouncements,
  type AnnouncementItem,
} from '../lib/announcements'
import { getSupabaseClient, getSupabaseRecoveryClient } from '../lib/supabase'
import {
  createGoogleAuthCallbackRunner,
  hasGoogleAuthCallbackCode,
  hasPasswordRecoveryCallback,
  startGoogleAuth,
  type GoogleAuthClient,
} from '../lib/googleAuth'
import { validatePasswordChange } from '../lib/authRecovery'
import { buildWebAuthCallbackUrl } from '../lib/webPortal'
import {
  AUTHOR_HANDLE,
  PIX_COPY_PASTE,
  PIX_KEY,
  PIX_QR_SRC,
  PIX_SUPPORT_COPY,
  PIX_SUPPORT_HEADING,
} from '../lib/pixSupport'
import { WebAuthCard } from './WebAuthCard'
import { AdminPanel, type AdminTab } from './AdminPanel'
import { FREE_PRO_ACCESS, fetchMyProAccess, type ProAccessStatus } from '../lib/proAccess'
import {
  FREEMIUM_CLOSED_SOURCE_NOTICE,
  FREEMIUM_INVITE_MESSAGE,
  isStripeCheckoutUiEnabled,
  OPEN_SOURCE_RESUMOS_NOTICE,
  openStripeBillingPortal,
  startStripeCheckout,
  type StripeCheckoutPlan,
} from '../lib/stripeBilling'
import {
  SUGGESTION_CATEGORY_LABELS,
  submitStudentSuggestion,
  type SuggestionCategory,
} from '../lib/suggestions'
import {
  CREATOR_CONTACTS,
  SUPPORT_MAILTO_URL,
  SUPPORT_TICKET_URL,
  type ContactChannel,
} from '../lib/supportContacts'
import { parseWebRoute } from './routes'
import './web.css'
import '@fontsource-variable/geist'

type Session = {
  user: { id: string; email?: string; user_metadata?: Record<string, unknown> }
}

const DOWNLOAD_URL = 'https://github.com/felipecabraw/resumoselect/releases/latest'
const REPO_URL = 'https://github.com/felipecabraw/resumoselect'

type AccountTab = 'billing' | 'profile' | 'updates' | 'help'

const ACCOUNT_PRO_SHOTS = [
  {
    id: 'mentor',
    title: 'Mentor & Edital Verticalizado',
    desc: 'Mega Dashboard, metas travadas, revisões 1·7·15·30d e Raio-X por matéria.',
    src: '/landing/pro-mentor-real.webp',
    alt: 'Tela real do Mentor de Estudos do ResumoSelect Pro',
  },
  {
    id: 'studio',
    title: 'Estúdio PDF & Word',
    desc: 'Apostila grifada na esquerda e editor rico nível Word na direita.',
    src: '/landing/pro-studio-real.webp',
    alt: 'Tela real do Estúdio PDF & Word do ResumoSelect Pro',
  },
  {
    id: 'highlighter',
    title: 'Extrator de Grifos',
    desc: 'Transforma PDFs e DOCX grifados em resumo pronto em segundos.',
    src: '/landing/pro-highlighter-real.webp',
    alt: 'Tela real do Extrator de Grifos do ResumoSelect Pro',
  },
  {
    id: 'flashcards',
    title: 'IA Coach & Flashcards Anki',
    desc: 'Baralhos por matéria com repetição espaçada SM-2 + tutor contextual.',
    src: '/landing/pro-flashcards-real.webp',
    alt: 'Tela real de IA Coach e Flashcards Anki do ResumoSelect Pro',
  },
] as const

const ACCOUNT_FREE_ITEMS = [
  'Captura global de texto (Alt+A), tela (Alt+S) e tópicos (Alt+Q)',
  'OCR local em português, pastas por matéria e busca sem acentos',
  'Exportação limpa em Word (DOCX), PDF e arquivo .resumoselect',
  'Uso 100% offline em SQLite + sincronização opcional gratuita',
]

const ACCOUNT_PRO_ITEMS = [
  'Mentor de Estudos, Mega Dashboard e Edital Verticalizado',
  'Estúdio PDF & Word lado a lado + Editor rico nível Word',
  'Extrator automático de grifos de PDF e DOCX (100% offline)',
  'IA Coach, Flashcards Anki (SM-2), Pomodoro e Áudio Foco offline',
]

const ACCOUNT_FAQS = [
  {
    question: 'O núcleo de resumos continua gratuito para sempre?',
    answer:
      'Sim! Capturar textos e imagens, OCR local, pastas, busca e exportar em Word/PDF seguem 100% gratuitos, ilimitados e open-source sob Licença MIT para sempre.',
  },
  {
    question: 'Paguei no site — como ativo o Freemium Pro no aplicativo Windows?',
    answer:
      'Basta entrar com este mesmo e-mail no aplicativo Windows. Assim que o pagamento é confirmado no site, o aplicativo detecta sua licença automaticamente ao voltar para a janela do programa.',
  },
  {
    question: 'Posso trocar o cartão ou cancelar a assinatura quando quiser?',
    answer:
      'Sim. Quando sua assinatura estiver ativa, o botão "Gerenciar assinatura" abre o portal seguro para trocar cartão, baixar recibos ou cancelar a renovação sem burocracia.',
  },
  {
    question: 'Os meus dados de cartão ficam salvos no ResumoSelect?',
    answer:
      'Não. Todo processamento financeiro ocorre diretamente no ambiente seguro da operadora de pagamentos — o ResumoSelect guarda apenas o status da licença e a validade.',
  },
]

const SUGGESTION_CATEGORIES: SuggestionCategory[] = ['recurso', 'editor', 'freemium', 'bug']

function describePaymentMethod(access: ProAccessStatus): { title: string; subtitle: string } {
  if (access.reason === 'creator') {
    return { title: 'Conta Criador', subtitle: 'Acesso vitalício administrativo' }
  }
  if (access.reason === 'courtesy') {
    return { title: 'Cortesia Pro oficial', subtitle: 'Sem cobrança recorrente' }
  }
  if (access.unlocked && access.reason === 'subscription') {
    const planLower = (access.plan ?? '').toLowerCase()
    if (planLower.includes('annual') || planLower.includes('anual') || planLower.includes('365')) {
      return { title: 'Cartão ou Pix · Anual', subtitle: 'Gerenciado em portal seguro' }
    }
    return { title: 'Cartão · Mensal', subtitle: 'Gerenciado em portal seguro' }
  }
  return {
    title: 'Nenhum cadastrado',
    subtitle: 'Cartão (mensal) ou Cartão/Pix (anual)',
  }
}

function describePlanHeadline(access: ProAccessStatus): { title: string; subtitle: string } {
  if (!access.unlocked) {
    return {
      title: 'Gratuito (Licença MIT)',
      subtitle: 'Resumos ilimitados para sempre',
    }
  }
  if (access.reason === 'creator') {
    return { title: 'Criador (Vitalício)', subtitle: 'Todos os recursos liberados' }
  }
  if (access.reason === 'courtesy') {
    return { title: 'Freemium Pro · Cortesia', subtitle: 'Ativo no aplicativo Windows' }
  }
  const planLower = (access.plan ?? '').toLowerCase()
  const label = planLower.includes('annual') || planLower.includes('anual')
    ? 'Freemium Pro · Anual'
    : planLower.includes('monthly') || planLower.includes('mensal')
      ? 'Freemium Pro · Mensal'
      : `Freemium Pro (${access.plan ?? 'Ativo'})`
  return { title: label, subtitle: 'Ativo no aplicativo Windows' }
}

function PortalContactIcon({ id }: { id: ContactChannel['id'] }) {
  switch (id) {
    case 'instagram-creator':
    case 'instagram-project':
      return <InstagramLogo size={16} weight="duotone" aria-hidden="true" />
    case 'x-creator':
      return <XLogo size={16} weight="bold" aria-hidden="true" />
    case 'email-support':
      return <EnvelopeSimple size={16} weight="duotone" aria-hidden="true" />
  }
}

function webAuthErrorMessage(reason: unknown, fallback: string): string {
  const code = reason && typeof reason === 'object' && 'code' in reason
    && typeof reason.code === 'string'
    ? reason.code
    : null
  const rawMessage = reason instanceof Error ? reason.message.trim() : ''
  const messages: Record<string, string> = {
    invalid_credentials: 'E-mail ou senha incorretos. Confira os dados e tente novamente.',
    invalid_login_credentials: 'E-mail ou senha incorretos. Confira os dados e tente novamente.',
    user_already_exists: 'Este e-mail já possui uma conta. Use a opção Entrar.',
    email_exists: 'Este e-mail já possui uma conta. Use a opção Entrar.',
    email_address_invalid: 'Digite um e-mail válido para continuar.',
    invalid_email: 'Digite um e-mail válido para continuar.',
    weak_password: 'Escolha uma senha mais forte, com pelo menos 8 caracteres.',
    password_too_short: 'A senha precisa ter pelo menos 8 caracteres.',
    signup_disabled: 'Novos cadastros estão temporariamente indisponíveis.',
    email_not_confirmed: 'Confirme seu e-mail com o código de 6 dígitos antes de entrar.',
    over_request_rate_limit: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
    request_rate_limit_exceeded: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
    over_email_send_rate_limit: 'Aguarde alguns instantes antes de solicitar outro código.',
    email_rate_limit_exceeded: 'Aguarde alguns instantes antes de solicitar outro código.',
    otp_expired: 'Este código expirou ou já foi utilizado. Solicite um novo código.',
    token_already_used: 'Este código já foi utilizado. Solicite um novo código.',
    invalid_email_code: 'Digite o código de 6 dígitos recebido por e-mail.',
    email_confirmation_failed: 'Não foi possível confirmar o e-mail agora.',
    email_confirmation_resend_failed: 'Não foi possível reenviar o código agora.',
    invalid_auth_session: 'A sessão não pôde ser iniciada. Tente novamente.',
    same_password: 'Escolha uma senha diferente da anterior.',
    password_reset_failed: 'Não foi possível enviar as instruções de recuperação agora.',
    password_update_failed: 'Não foi possível atualizar sua senha agora.',
    web_portal_not_configured: 'O portal web ainda não foi configurado para recuperar a senha.',
    invalid_user_token: 'Sua sessão expirou. Entre novamente para continuar.',
  }
  return messages[code ?? '']
    ?? (/failed to fetch|network|timeout/iu.test(rawMessage)
      ? 'Não foi possível conectar ao serviço. Verifique sua internet e tente novamente.'
      : fallback)
}

function requiresEmailConfirmation(reason: unknown): boolean {
  const code = reason && typeof reason === 'object' && 'code' in reason
    && typeof reason.code === 'string'
    ? reason.code
    : null
  const rawMessage = reason instanceof Error ? reason.message : ''
  return code === 'email_not_confirmed' || /\bemail(?: address)? not confirmed\b/iu.test(rawMessage)
}

function routeToHash(name: 'home' | 'auth' | 'account' | 'admin') {
  if (name === 'home') return '#/inicio'
  if (name === 'account') return '#/conta'
  if (name === 'admin') return '#/admin'
  return '#/entrar'
}

const CREATOR_EMAIL = 'felipecabraw@gmail.com'

export function WebPortal() {
  const supabase = useMemo(() => getSupabaseClient(), [])
  const recoverySupabase = useMemo(() => getSupabaseRecoveryClient(), [])
  const runGoogleAuthCallback = useMemo(
    () => createGoogleAuthCallbackRunner(supabase as unknown as GoogleAuthClient),
    [supabase],
  )
  const [route, setRoute] = useState(() => {
    const parsed = parseWebRoute(window.location.hash)
    if (window.location.pathname === '/auth/callback' && parsed.name === 'home') {
      return { name: 'callback' as const, plan: null }
    }
    if (window.location.pathname.replace(/\/$/, '') === '/metricas' && parsed.name === 'home') {
      return { name: 'metrics' as const, plan: null }
    }
    if (window.location.pathname.replace(/\/$/, '') === '/admin' && parsed.name === 'home') {
      return { name: 'admin' as const, plan: null }
    }
    return parsed
  })
  const [session, setSession] = useState<Session | null>(null)
  const [verifiedAdminUserId, setVerifiedAdminUserId] = useState<string | null>(null)
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab>('metrics')
  const isCreatorAdmin = Boolean(
    session
      && (session.user.email?.trim().toLowerCase() === CREATOR_EMAIL
        || verifiedAdminUserId === session.user.id),
  )
  const [publishedAnnouncements, setPublishedAnnouncements] = useState<AnnouncementItem[]>(() =>
    mergeAnnouncements([], BUILTIN_RELEASE_ANNOUNCEMENTS),
  )
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [googleBusy, setGoogleBusy] = useState(false)
  const [authMode, setAuthMode] = useState<'signIn' | 'signUp' | 'requestReset' | 'updatePassword' | 'confirmEmail'>(() => (
    window.location.hash.startsWith('#/criar-conta') ? 'signUp' : 'signIn'
  ))
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copiedPix, setCopiedPix] = useState<'key' | 'brcode' | null>(null)
  const [proAccess, setProAccess] = useState<ProAccessStatus>(FREE_PRO_ACCESS)
  const [stripeBusy, setStripeBusy] = useState(false)
  const [stripeError, setStripeError] = useState<string | null>(null)
  const stripeCheckoutReady = isStripeCheckoutUiEnabled()
  const [accountTab, setAccountTab] = useState<AccountTab>('billing')
  const [profileNameDraft, setProfileNameDraft] = useState<string | null>(null)
  const [profileBusy, setProfileBusy] = useState(false)
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [resetBusy, setResetBusy] = useState(false)
  const [resetFeedback, setResetFeedback] = useState<string | null>(null)
  const [suggestionCategory, setSuggestionCategory] = useState<SuggestionCategory>('recurso')
  const [suggestionMessage, setSuggestionMessage] = useState('')
  const [suggestionBusy, setSuggestionBusy] = useState(false)
  const [suggestionFeedback, setSuggestionFeedback] = useState<string | null>(null)
  const [suggestionError, setSuggestionError] = useState<string | null>(null)

  const navigate = useCallback((hash: string) => {
    window.location.hash = hash.replace(/^#?/, '#')
  }, [])

  const refreshAccount = useCallback(async () => {
    const { data, error: sessionError } = await supabase.auth.getSession()
    if (sessionError) throw sessionError
    const currentSession = data.session as Session | null
    setSession(currentSession)
    return currentSession
  }, [supabase])

  useEffect(() => {
    const onHashChange = () => {
      const nextRoute = parseWebRoute(window.location.hash)
      setRoute(nextRoute)
      if (window.location.hash.startsWith('#/criar-conta')) setAuthMode('signUp')
      if (window.location.hash.startsWith('#/entrar')) setAuthMode('signIn')
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    if (!session) return
    const currentUserId = session.user.id
    let active = true
    let pollTimer: number | null = null
    const checkoutParam = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('checkout')

    void checkIsCreatorAdmin().then((verified) => {
      if (active && verified) setVerifiedAdminUserId(currentUserId)
    })

    const checkAccess = async (attempt = 0) => {
      try {
        const status = await fetchMyProAccess()
        if (!active) return
        setProAccess(status)
        if (checkoutParam === 'cancel' && attempt === 0) {
          setMessage('Checkout cancelado. Nenhuma cobrança foi realizada.')
        } else if (checkoutParam === 'success') {
          if (status.unlocked) {
            setMessage(
              'Licença Freemium Pro liberada! Basta voltar ao aplicativo Windows com esta mesma conta.',
            )
            return
          }
          setMessage('Pagamento recebido! Confirmando a liberação da sua licença Freemium Pro…')
          if (attempt < 6) {
            pollTimer = window.setTimeout(() => {
              void checkAccess(attempt + 1)
            }, 2500)
          }
        }
      } catch {
        if (active) setProAccess(FREE_PRO_ACCESS)
      }
    }

    void checkAccess(0)
    return () => {
      active = false
      if (pollTimer !== null) window.clearTimeout(pollTimer)
    }
  }, [session, route.name])

  const handleStripeCheckout = async (plan: StripeCheckoutPlan) => {
    setStripeBusy(true)
    setStripeError(null)
    try {
      const url = await startStripeCheckout(plan)
      window.location.assign(url)
    } catch (cause) {
      setStripeError(cause instanceof Error ? cause.message : 'Não foi possível abrir o checkout Stripe.')
    } finally {
      setStripeBusy(false)
    }
  }

  const handleOpenBillingPortal = async () => {
    setStripeBusy(true)
    setStripeError(null)
    try {
      const url = await openStripeBillingPortal()
      window.location.assign(url)
    } catch (cause) {
      setStripeError(cause instanceof Error ? cause.message : 'Não foi possível abrir o portal da assinatura.')
    } finally {
      setStripeBusy(false)
    }
  }

  const currentFullName =
    typeof session?.user.user_metadata?.full_name === 'string'
      ? session.user.user_metadata.full_name
      : ''
  const profileNameValue = profileNameDraft ?? currentFullName

  const handleProfileSave = async (event: React.FormEvent) => {
    event.preventDefault()
    const cleanName = profileNameValue.trim().replace(/\s+/gu, ' ')
    if (cleanName.length < 2) {
      setProfileError('Digite seu nome com pelo menos 2 caracteres.')
      return
    }
    setProfileBusy(true)
    setProfileError(null)
    setProfileFeedback(null)
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        data: { full_name: cleanName },
      })
      if (updateError) throw updateError
      await refreshAccount()
      setProfileNameDraft(null)
      setProfileFeedback('Nome atualizado com sucesso.')
    } catch (reason) {
      setProfileError(webAuthErrorMessage(reason, 'Não foi possível salvar seu nome agora.'))
    } finally {
      setProfileBusy(false)
    }
  }

  const handleSendPasswordResetFromProfile = async () => {
    const email = session?.user.email?.trim().toLowerCase()
    if (!email) return
    setResetBusy(true)
    setResetFeedback(null)
    setProfileError(null)
    try {
      const redirectTo = buildWebAuthCallbackUrl(window.location.origin)
      if (!redirectTo) throw new Error('web_portal_not_configured')
      const { error: resetError } = await recoverySupabase.auth.resetPasswordForEmail(email, {
        redirectTo,
      })
      if (resetError) throw resetError
      setResetFeedback(`Enviamos um link seguro para redefinir sua senha em ${email}.`)
    } catch (reason) {
      setProfileError(webAuthErrorMessage(reason, 'Não foi possível enviar o link de redefinição agora.'))
    } finally {
      setResetBusy(false)
    }
  }

  const handleSubmitSuggestion = async (event: React.FormEvent) => {
    event.preventDefault()
    setSuggestionBusy(true)
    setSuggestionError(null)
    setSuggestionFeedback(null)
    try {
      const planSummary = describePlanHeadline(proAccess).title
      await submitStudentSuggestion({
        category: suggestionCategory,
        message: suggestionMessage,
        planLabel: planSummary,
      })
      setSuggestionMessage('')
      setSuggestionFeedback('Sugestão enviada! Ela já aparece no painel do criador para análise.')
    } catch (cause) {
      setSuggestionError(
        cause instanceof Error ? cause.message : 'Não foi possível enviar sua sugestão agora.',
      )
    } finally {
      setSuggestionBusy(false)
    }
  }

  useEffect(() => {
    let active = true
    if (route.name !== 'account') return () => { active = false }
    void fetchPublishedAnnouncements(20).then((remote) => {
      if (active) setPublishedAnnouncements(mergeAnnouncements(remote, BUILTIN_RELEASE_ANNOUNCEMENTS))
    })
    return () => {
      active = false
    }
  }, [route.name])

  useEffect(() => {
    let disposed = false
    const initialize = async () => {
      try {
        const callbackHref = window.location.href
        const recoveryCallback = hasPasswordRecoveryCallback(callbackHref)
        let callbackResult: unknown | null = null
        if (recoveryCallback) {
          const { data: recoveryData, error: recoveryError } = await recoverySupabase.auth.getSession()
          if (recoveryError) throw recoveryError
          const recoverySession = recoveryData.session
          if (!recoverySession) throw new Error('invalid_auth_session')
          const { error: sessionError } = await supabase.auth.setSession({
            access_token: recoverySession.access_token,
            refresh_token: recoverySession.refresh_token,
          })
          if (sessionError) throw sessionError
        } else {
          callbackResult = await runGoogleAuthCallback(callbackHref)
        }
        if (recoveryCallback && !disposed) {
          window.history.replaceState({}, document.title, '/')
          setAuthMode('updatePassword')
          setRoute({ name: 'auth', plan: null })
          setLoading(false)
          return
        } else if ((callbackResult || hasGoogleAuthCallbackCode(callbackHref)) && !disposed) {
          window.history.replaceState({}, document.title, '/')
          navigate(routeToHash('account'))
        }
        await refreshAccount()
      } catch (reason) {
        if (!disposed) setError(webAuthErrorMessage(reason, 'Não foi possível carregar sua conta.'))
      } finally {
        if (!disposed) setLoading(false)
      }
    }
    void initialize()
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession as Session | null)
      if (nextSession) window.setTimeout(() => { void refreshAccount().catch(() => undefined) }, 0)
    })
    return () => {
      disposed = true
      data.subscription.unsubscribe()
    }
  }, [navigate, recoverySupabase, refreshAccount, runGoogleAuthCallback, supabase])

  const handleAuthSubmit = useCallback(async (values: { fullName: string; email: string; password: string }) => {
    setBusy(true)
    setError(null)
    setMessage(null)
    const normalizedEmail = values.email.trim().toLowerCase()
    try {
      const result = authMode === 'signIn'
        ? await supabase.auth.signInWithPassword({ email: normalizedEmail, password: values.password })
        : await supabase.auth.signUp({
          email: normalizedEmail,
          password: values.password,
          options: { data: { full_name: values.fullName.trim().replace(/\s+/gu, ' ') } },
        })
      if (result.error) throw result.error
      if (!result.data.session) {
        if (authMode !== 'signUp') throw new Error('invalid_auth_session')
        setConfirmationEmail(normalizedEmail)
        setAuthMode('confirmEmail')
        setMessage('Conta criada. Digite o código enviado ao seu e-mail para confirmar.')
        return
      }
      setConfirmationEmail(null)
      setSession(result.data.session as Session)
      await refreshAccount()
      if (route.name !== 'metrics' && route.name !== 'admin') navigate(routeToHash('account'))
    } catch (reason) {
      if (authMode === 'signIn' && requiresEmailConfirmation(reason)) {
        setConfirmationEmail(normalizedEmail)
        setAuthMode('confirmEmail')
        setMessage('Confirme seu e-mail com o código de 6 dígitos enviado para sua caixa de entrada.')
      } else {
        setError(webAuthErrorMessage(reason, 'Não foi possível concluir o acesso.'))
      }
    } finally {
      setBusy(false)
    }
  }, [authMode, navigate, refreshAccount, route.name, supabase])

  const handleEmailConfirmation = useCallback(async (email: string, token: string) => {
    const normalizedEmail = email.trim().toLowerCase()
    const normalizedToken = token.replace(/\D/gu, '')
    if (!/^\d{6}$/u.test(normalizedToken)) {
      setError('Digite o código de 6 dígitos recebido por e-mail.')
      return
    }
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const { data, error: confirmationError } = await supabase.auth.verifyOtp({
        email: normalizedEmail,
        token: normalizedToken,
        type: 'signup',
      })
      if (confirmationError) throw confirmationError
      if (!data.session) throw new Error('invalid_auth_session')
      setConfirmationEmail(null)
      setSession(data.session as Session)
      await refreshAccount()
      navigate(routeToHash('account'))
    } catch (reason) {
      setError(webAuthErrorMessage(reason, 'Não foi possível confirmar o e-mail.'))
    } finally {
      setBusy(false)
    }
  }, [navigate, refreshAccount, supabase])

  const handleResendConfirmation = useCallback(async (email: string) => {
    const normalizedEmail = email.trim().toLowerCase()
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const { error: resendError } = await supabase.auth.resend({
        email: normalizedEmail,
        type: 'signup',
      })
      if (resendError) throw resendError
      setMessage('Novo código enviado. Confira sua caixa de entrada e o spam.')
    } catch (reason) {
      setError(webAuthErrorMessage(reason, 'Não foi possível reenviar o código.'))
    } finally {
      setBusy(false)
    }
  }, [supabase])

  const handlePasswordResetRequest = useCallback(async (email: string) => {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const redirectTo = buildWebAuthCallbackUrl(window.location.origin)
      if (!redirectTo) throw new Error('web_portal_not_configured')
      const { error: resetError } = await recoverySupabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo },
      )
      if (resetError) throw resetError
      setAuthMode('signIn')
      setMessage('Se o e-mail estiver cadastrado, enviaremos instruções para recuperar sua conta.')
    } catch (reason) {
      setError(webAuthErrorMessage(reason, 'Não foi possível iniciar a recuperação da senha.'))
    } finally {
      setBusy(false)
    }
  }, [recoverySupabase])

  const handlePasswordUpdate = useCallback(async (password: string, confirmation: string) => {
    const validation = validatePasswordChange(password, confirmation)
    if (validation) {
      setError(validation.message)
      return
    }
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) throw updateError
      await refreshAccount()
      setAuthMode('signIn')
      setMessage('Senha alterada com sucesso. Sua conta continua protegida.')
      navigate(routeToHash('account'))
    } catch (reason) {
      setError(webAuthErrorMessage(reason, 'Não foi possível atualizar sua senha.'))
    } finally {
      setBusy(false)
    }
  }, [navigate, refreshAccount, supabase])

  const handleGoogle = useCallback(async () => {
    setGoogleBusy(true)
    setError(null)
    try {
      await startGoogleAuth(supabase as unknown as GoogleAuthClient)
    } catch (reason) {
      setGoogleBusy(false)
      setError(webAuthErrorMessage(reason, 'Não foi possível iniciar o login com Google.'))
    }
  }, [supabase])

  const handleSignOut = useCallback(async () => {
    setBusy(true)
    try {
      await supabase.auth.signOut({ scope: 'local' })
      setSession(null)
      navigate(routeToHash('home'))
    } finally {
      setBusy(false)
    }
  }, [navigate, supabase])

  const handleCopyPix = useCallback(async (value: string, kind: 'key' | 'brcode') => {
    try {
      await navigator.clipboard?.writeText(value)
      setCopiedPix(kind)
      window.setTimeout(() => {
        setCopiedPix((current) => (current === kind ? null : current))
      }, 2500)
    } catch {
      setCopiedPix(null)
    }
  }, [])

  if (route.name === 'home') return <LandingPage />
  if (route.name === 'notFound') {
    return (
      <main className="public-article">
        <h1>Página não encontrada</h1>
        <p>Confira o endereço ou volte ao início.</p>
        <a href="/">Voltar ao início</a>
      </main>
    )
  }
  const callbackPending = window.location.pathname === '/auth/callback'
    && (hasGoogleAuthCallbackCode() || hasPasswordRecoveryCallback())
  if (loading || route.name === 'callback' || callbackPending) {
    if (!loading && error) {
      return (
        <main className="web-page web-loading-page">
          <strong>Não foi possível concluir o login</strong>
          <p className="web-form-error" role="alert">{error}</p>
          <a className="web-secondary-button" href="#/entrar">Voltar para entrar</a>
        </main>
      )
    }
    return (
      <main className="web-page web-loading-page">
        <img src="/app-icon.png" alt="" width="48" height="48" />
        <strong>Preparando sua conta…</strong>
      </main>
    )
  }

  const renderHeader = () => (
    <header className="web-portal-header">
      <a className="web-portal-brand" href="#/inicio">
        <img src="/app-icon.png" alt="" width="34" height="34" />
        <span><strong>ResumoSelect</strong><small>Gratuito · Licença MIT</small></span>
      </a>
      <nav aria-label="Área do aluno">
        <a href="#/inicio">Início</a>
        {session ? (
          <>
            {isCreatorAdmin && (
              <a
                href="#/admin"
                onClick={() => setAdminInitialTab('metrics')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#0f766e', fontWeight: 600 }}
              >
                <ShieldCheck aria-hidden="true" size={16} weight="fill" />
                Painel do Admin
              </a>
            )}
            <a className="web-header-account" href="#/conta">
              <UserCircle aria-hidden="true" size={17} />
              Área do aluno
            </a>
          </>
        ) : (
          <a href="#/entrar">Área do aluno</a>
        )}
      </nav>
    </header>
  )

  const renderAuth = () => (
    <main className="web-page web-auth-page">
      <div className="web-auth-aside">
        <span className="web-eyebrow">Área do aluno · Licença MIT</span>
        <h1>Entre ou faça seu cadastro gratuito no ResumoSelect.</h1>
        <p>
          Crie sua conta gratuita de aluno para sincronizar pastas, resumos e imagens entre seus
          computadores no Windows, acompanhar avisos das atualizações ou recuperar sua senha.
        </p>
        <div><CheckCircle aria-hidden="true" size={18} weight="duotone" />Resumos 100% gratuitos, ilimitados e open-source (Licença MIT)</div>
        <div><Crown aria-hidden="true" size={18} weight="duotone" />Recursos extras Freemium Pro opcionais (código fechado · Stripe)</div>
        <div><LockKey aria-hidden="true" size={18} weight="duotone" />Dados isolados por usuário no Supabase</div>
      </div>
      <WebAuthCard
        busy={busy}
        error={error}
        googleBusy={googleBusy}
        initialEmail={confirmationEmail ?? ''}
        mode={authMode}
        onConfirmEmail={handleEmailConfirmation}
        onGoogle={handleGoogle}
        onModeChange={(nextMode) => {
          setAuthMode(nextMode)
          if (nextMode === 'requestReset' || nextMode === 'updatePassword' || nextMode === 'confirmEmail') return
          setConfirmationEmail(null)
          navigate(nextMode === 'signUp' ? '#/criar-conta' : '#/entrar')
        }}
        onResetPassword={handlePasswordResetRequest}
        onResendConfirmation={handleResendConfirmation}
        onSubmit={handleAuthSubmit}
        onUpdatePassword={handlePasswordUpdate}
      />
    </main>
  )

  const renderAccount = () => {
    const firstName =
      currentFullName.trim().split(' ')[0]
      || session?.user.email?.split('@')[0]
      || 'estudante'
    const planHeadline = describePlanHeadline(proAccess)
    const paymentMethod = describePaymentMethod(proAccess)
    const formattedExpiry = proAccess.expiresAt
      ? new Date(proAccess.expiresAt).toLocaleDateString('pt-BR')
      : null

    return (
      <main className="web-page web-account-page">
        <section className="web-account-summary-card" aria-label="Resumo da conta">
          <div className="web-summary-top">
            <div className="web-summary-who">
              <span className="web-eyebrow">
                {isCreatorAdmin
                  ? 'Área do aluno · Conta Criador (Admin)'
                  : 'Área do aluno · Sincronização na nuvem'}
              </span>
              <h1>Olá, {firstName}.</h1>
              <div className="web-summary-pills">
                <span className="web-pill web-pill--free">
                  <LockSimpleOpen aria-hidden="true" size={13} weight="bold" />
                  Núcleo Resumos · Grátis MIT para sempre
                </span>
                {proAccess.unlocked ? (
                  <span className="web-pill web-pill--pro">
                    <Crown aria-hidden="true" size={13} weight="fill" />
                    {planHeadline.title}
                  </span>
                ) : (
                  <span className="web-pill web-pill--amber">
                    <Sparkle aria-hidden="true" size={13} weight="fill" />
                    Freemium Pro · Em breve
                  </span>
                )}
                {formattedExpiry && (
                  <span className="web-pill web-pill--neutral">
                    Válido até {formattedExpiry}
                  </span>
                )}
              </div>
            </div>

            <div className="web-summary-actions">
              {proAccess.unlocked && proAccess.reason === 'subscription' && stripeCheckoutReady && (
                <button
                  type="button"
                  className="web-secondary-button"
                  disabled={stripeBusy}
                  onClick={() => { void handleOpenBillingPortal() }}
                >
                  <CreditCard aria-hidden="true" size={16} weight="duotone" />
                  {stripeBusy ? 'Abrindo…' : 'Gerenciar assinatura'}
                </button>
              )}
              <a className="web-primary-button" href={DOWNLOAD_URL} target="_blank" rel="noreferrer">
                <DownloadSimple aria-hidden="true" size={17} weight="bold" />
                Baixar para Windows
              </a>
            </div>
          </div>

          <div className="web-win-sync-strip">
            <span className="web-win-sync-text">
              <span className="web-win-sync-dot" aria-hidden="true" />
              <strong>Conectado ao app Windows:</strong>{' '}
              ao assinar aqui no site, os recursos Pro desbloqueiam automaticamente no seu computador.
            </span>
            <span className="web-win-sync-email">{session?.user.email ?? ''}</span>
          </div>

          {isCreatorAdmin && (
            <div className="web-admin-shortcut-bar">
              <span>
                <ShieldCheck aria-hidden="true" size={16} weight="fill" />
                <strong>Painel do Admin:</strong>
              </span>
              <div className="web-admin-shortcut-actions">
                <button
                  type="button"
                  className="web-secondary-button web-btn-compact"
                  onClick={() => {
                    setAdminInitialTab('metrics')
                    navigate('#/admin')
                  }}
                >
                  <ChartBar aria-hidden="true" size={15} />
                  Métricas
                </button>
                <button
                  type="button"
                  className="web-secondary-button web-btn-compact"
                  onClick={() => {
                    setAdminInitialTab('announcements')
                    navigate('#/admin')
                  }}
                >
                  <Bell aria-hidden="true" size={15} />
                  Avisos
                </button>
                <button
                  type="button"
                  className="web-secondary-button web-btn-compact"
                  onClick={() => {
                    setAdminInitialTab('pro_grants')
                    navigate('#/admin')
                  }}
                >
                  <Crown aria-hidden="true" size={15} />
                  Cortesias &amp; Pro
                </button>
                <button
                  type="button"
                  className="web-secondary-button web-btn-compact"
                  onClick={() => {
                    setAdminInitialTab('suggestions')
                    navigate('#/admin')
                  }}
                >
                  <ChatCircleText aria-hidden="true" size={15} />
                  Sugestões
                </button>
              </div>
            </div>
          )}
        </section>

        {message && <p className="web-inline-banner" role="status">{message}</p>}
        {error && <p className="web-form-error" role="alert">{error}</p>}

        <nav className="web-account-tabs" role="tablist" aria-label="Seções da Área do aluno">
          <button
            type="button"
            role="tab"
            aria-selected={accountTab === 'billing'}
            className={accountTab === 'billing' ? 'is-active' : ''}
            onClick={() => setAccountTab('billing')}
          >
            <Crown aria-hidden="true" size={16} weight="duotone" />
            Assinatura &amp; Recursos
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={accountTab === 'profile'}
            className={accountTab === 'profile' ? 'is-active' : ''}
            onClick={() => setAccountTab('profile')}
          >
            <UserCircle aria-hidden="true" size={16} weight="duotone" />
            Meus Dados
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={accountTab === 'updates'}
            className={accountTab === 'updates' ? 'is-active' : ''}
            onClick={() => setAccountTab('updates')}
          >
            <Bell aria-hidden="true" size={16} weight="duotone" />
            Atualizações &amp; Sugestões
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={accountTab === 'help'}
            className={accountTab === 'help' ? 'is-active' : ''}
            onClick={() => setAccountTab('help')}
          >
            <Question aria-hidden="true" size={16} weight="duotone" />
            FAQ &amp; Contatos
          </button>
        </nav>

        <section className="web-account-content" aria-labelledby="web-account-tab-heading">
          {accountTab === 'billing' && (
            <div className="web-tab-stack">
              <div className="web-panel-head">
                <div>
                  <span className="web-eyebrow">Assinatura e licença</span>
                  <h2 id="web-account-tab-heading">Configuração da assinatura &amp; pagamento</h2>
                  <p>
                    Assine ou gerencie pelo site — o aplicativo Windows reconhece sua licença
                    automaticamente.
                  </p>
                </div>
              </div>

              <div className="web-billing-metrics" role="status">
                <div className="web-metric-card">
                  <span>Plano atual</span>
                  <strong>{planHeadline.title}</strong>
                  <small>{planHeadline.subtitle}</small>
                </div>
                <div className="web-metric-card">
                  <span>Método de pagamento</span>
                  <strong>{paymentMethod.title}</strong>
                  <small>{paymentMethod.subtitle}</small>
                </div>
                <div className="web-metric-card">
                  <span>{proAccess.unlocked ? 'Validade da licença' : 'Freemium Pro'}</span>
                  <strong>
                    {proAccess.unlocked
                      ? (formattedExpiry ?? 'Vitalício')
                      : 'Lançamento em breve'}
                  </strong>
                  <small>
                    {proAccess.unlocked
                      ? 'Cancelamento livre quando quiser'
                      : 'Ainda não estamos cobrando'}
                  </small>
                </div>
              </div>

              {stripeError && (
                <p className="web-form-error" role="alert">
                  {stripeError}
                </p>
              )}

              <div className="web-billing-actions">
                {proAccess.unlocked && proAccess.reason === 'subscription' && stripeCheckoutReady && (
                  <button
                    type="button"
                    className="web-primary-button"
                    disabled={stripeBusy}
                    onClick={() => { void handleOpenBillingPortal() }}
                  >
                    <CreditCard aria-hidden="true" size={16} weight="duotone" />
                    {stripeBusy ? 'Abrindo portal…' : 'Trocar cartão / Gerenciar assinatura'}
                  </button>
                )}

                {!proAccess.unlocked && stripeCheckoutReady && (
                  <>
                    <button
                      type="button"
                      className="web-primary-button"
                      disabled={stripeBusy}
                      onClick={() => { void handleStripeCheckout('monthly') }}
                    >
                      <Crown aria-hidden="true" size={16} weight="fill" />
                      Assinar Mensal (Cartão)
                    </button>
                    <button
                      type="button"
                      className="web-secondary-button"
                      disabled={stripeBusy}
                      onClick={() => { void handleStripeCheckout('annual') }}
                    >
                      Assinar Anual (Cartão ou Pix)
                    </button>
                  </>
                )}

                {!proAccess.unlocked && !stripeCheckoutReady && (
                  <p className="web-billing-soon-note">
                    <Sparkle aria-hidden="true" size={15} weight="fill" />
                    <span>
                      <strong>Assinatura Freemium Pro em preparação:</strong> ainda não estamos
                      cobrando. Contas convidadas com cortesia já desbloqueiam automaticamente no
                      app Windows.
                    </span>
                  </p>
                )}
              </div>

              <div className="web-tier-grid">
                <article className="web-tier-card web-tier-card--mit">
                  <span className="web-pill web-pill--free">
                    <LockSimpleOpen aria-hidden="true" size={13} weight="bold" />
                    Grátis para sempre · Licença MIT
                  </span>
                  <h3>Núcleo de Resumos (Open-Source)</h3>
                  <p>{OPEN_SOURCE_RESUMOS_NOTICE}</p>
                  <ul>
                    {ACCOUNT_FREE_ITEMS.map((item) => (
                      <li key={item}>
                        <CheckCircle aria-hidden="true" size={15} weight="fill" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <a
                    className="web-secondary-button web-btn-compact"
                    href={REPO_URL}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <GithubLogo aria-hidden="true" size={15} />
                    Ver código no GitHub
                  </a>
                </article>

                <article className="web-tier-card web-tier-card--pro">
                  <span className="web-pill web-pill--pro">
                    <LockSimple aria-hidden="true" size={13} weight="bold" />
                    Código fechado · Assinatura simbólica
                  </span>
                  <h3>Módulos Freemium Pro no app</h3>
                  <p>{FREEMIUM_CLOSED_SOURCE_NOTICE} {FREEMIUM_INVITE_MESSAGE}</p>
                  <ul>
                    {ACCOUNT_PRO_ITEMS.map((item) => (
                      <li key={item}>
                        <CheckCircle aria-hidden="true" size={15} weight="fill" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              </div>

              <div className="web-pro-showcase">
                <div className="web-pro-showcase-head">
                  <h3>Recursos Freemium Pro dentro do aplicativo Windows</h3>
                  <p>
                    Telas reais da aplicação desktop — + <strong>Pomodoro integrado</strong> com
                    horas líquidas e <strong>Áudio Foco 100% offline</strong>.
                  </p>
                </div>

                <div className="web-pro-gallery">
                  {ACCOUNT_PRO_SHOTS.map((shot) => (
                    <article key={shot.id} className="web-pro-shot-card">
                      <img src={shot.src} alt={shot.alt} loading="lazy" />
                      <div className="web-pro-shot-body">
                        <div className="web-pro-shot-head">
                          <strong>{shot.title}</strong>
                          <span
                            className={`web-pill ${proAccess.unlocked ? 'web-pill--free' : 'web-pill--pro'}`}
                          >
                            {proAccess.unlocked ? 'Ativo' : 'Pro'}
                          </span>
                        </div>
                        <p>{shot.desc}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          )}

          {accountTab === 'profile' && (
            <div className="web-tab-stack">
              <div className="web-panel-head">
                <div>
                  <span className="web-eyebrow">Sua conta</span>
                  <h2 id="web-account-tab-heading">Dados do usuário</h2>
                  <p>
                    Estas informações identificam sua conta no site e na sincronização do aplicativo
                    Windows. Desenvolvido por {AUTHOR_HANDLE}.
                  </p>
                </div>
              </div>

              <form className="web-profile-form" onSubmit={(event) => { void handleProfileSave(event) }}>
                <div className="web-form-row-2">
                  <label className="web-field">
                    <span>Nome completo</span>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={120}
                      value={profileNameValue}
                      onChange={(event) => setProfileNameDraft(event.target.value)}
                      placeholder="Como deseja ser chamado(a)"
                    />
                  </label>

                  <label className="web-field">
                    <span>E-mail da conta (verificado)</span>
                    <input
                      type="email"
                      value={session?.user.email ?? ''}
                      readOnly
                      aria-readonly="true"
                    />
                  </label>
                </div>

                {profileFeedback && (
                  <p className="web-inline-banner" role="status">{profileFeedback}</p>
                )}
                {profileError && (
                  <p className="web-form-error" role="alert">{profileError}</p>
                )}

                <div className="web-form-actions">
                  <button
                    type="submit"
                    className="web-primary-button"
                    disabled={profileBusy}
                  >
                    {profileBusy ? 'Salvando…' : 'Salvar nome'}
                  </button>
                </div>
              </form>

              <div className="web-security-card">
                <div>
                  <h3>Segurança e senha</h3>
                  <p>
                    Precisa alterar sua senha? Enviamos um link seguro de redefinição para o seu
                    e-mail cadastrado.
                  </p>
                  {resetFeedback && (
                    <p className="web-inline-message" role="status">{resetFeedback}</p>
                  )}
                </div>
                <button
                  type="button"
                  className="web-secondary-button"
                  disabled={resetBusy}
                  onClick={() => { void handleSendPasswordResetFromProfile() }}
                >
                  <LockKey aria-hidden="true" size={16} />
                  {resetBusy ? 'Enviando link…' : 'Enviar link para trocar senha'}
                </button>
              </div>
            </div>
          )}

          {accountTab === 'updates' && (
            <div className="web-tab-stack">
              <div className="web-updates-grid">
                <section className="web-subpanel" aria-labelledby="web-account-tab-heading">
                  <div className="web-panel-head">
                    <div>
                      <span className="web-eyebrow">Novidades do app</span>
                      <h2 id="web-account-tab-heading">Painel de atualizações</h2>
                      <p>Últimas versões, correções e comunicados oficiais.</p>
                    </div>
                  </div>

                  <div className="web-notice-list">
                    {publishedAnnouncements.slice(0, 6).map((item) => (
                      <article key={item.id} className="web-notice-item">
                        <div className="web-notice-meta">
                          <span className="web-pill web-pill--free">
                            {ANNOUNCEMENT_CATEGORY_LABELS[item.category]}
                          </span>
                          {item.version && (
                            <span className="web-notice-version">
                              v{item.version.replace(/^v/i, '')}
                            </span>
                          )}
                        </div>
                        <strong>{item.title}</strong>
                        <p>{item.body}</p>
                      </article>
                    ))}
                  </div>
                </section>

                <section className="web-subpanel" aria-labelledby="web-suggestions-title">
                  <div className="web-panel-head">
                    <div>
                      <span className="web-eyebrow">Construído com a comunidade</span>
                      <h2 id="web-suggestions-title">Campo de sugestões</h2>
                      <p>
                        Sua ideia vai direto para o painel do criador e ajuda a definir as próximas
                        melhorias do ResumoSelect.
                      </p>
                    </div>
                  </div>

                  <form
                    className="web-suggestion-form"
                    onSubmit={(event) => { void handleSubmitSuggestion(event) }}
                  >
                    <label className="web-field">
                      <span>Tema da sugestão</span>
                      <select
                        value={suggestionCategory}
                        onChange={(event) =>
                          setSuggestionCategory(event.target.value as SuggestionCategory)
                        }
                      >
                        {SUGGESTION_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {SUGGESTION_CATEGORY_LABELS[cat]}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="web-field">
                      <span>Sua sugestão</span>
                      <textarea
                        rows={5}
                        required
                        minLength={8}
                        maxLength={1500}
                        value={suggestionMessage}
                        onChange={(event) => setSuggestionMessage(event.target.value)}
                        placeholder="Conte qual recurso, ajuste ou correção deixaria seus estudos ainda melhores no ResumoSelect…"
                      />
                    </label>

                    {suggestionFeedback && (
                      <p className="web-inline-banner" role="status">{suggestionFeedback}</p>
                    )}
                    {suggestionError && (
                      <p className="web-form-error" role="alert">{suggestionError}</p>
                    )}

                    <div className="web-form-actions">
                      <button
                        type="submit"
                        className="web-primary-button"
                        disabled={suggestionBusy}
                      >
                        <PaperPlaneTilt aria-hidden="true" size={16} weight="fill" />
                        {suggestionBusy ? 'Enviando…' : 'Enviar sugestão'}
                      </button>
                    </div>
                  </form>
                </section>
              </div>
            </div>
          )}

          {accountTab === 'help' && (
            <div className="web-tab-stack">
              <div className="web-panel-head">
                <div>
                  <span className="web-eyebrow">Ajuda e suporte</span>
                  <h2 id="web-account-tab-heading">Perguntas frequentes (FAQ) e Contatos</h2>
                  <p>
                    Dúvidas sobre a licença MIT, assinatura Freemium Pro ou sincronização no
                    Windows.
                  </p>
                </div>
              </div>

              <div className="web-faq-list">
                {ACCOUNT_FAQS.map((faq, index) => (
                  <details key={faq.question} className="web-faq-item" open={index === 0}>
                    <summary>{faq.question}</summary>
                    <p>{faq.answer}</p>
                  </details>
                ))}
              </div>

              <div className="web-contacts-block">
                <h3>Canais oficiais e suporte</h3>
                <div className="web-contacts-grid">
                  {CREATOR_CONTACTS.map((contact) => (
                    <a
                      key={contact.id}
                      className="web-contact-chip"
                      href={contact.href}
                      target={contact.external ? '_blank' : undefined}
                      rel={contact.external ? 'noreferrer' : undefined}
                    >
                      <span className="web-contact-chip-icon">
                        <PortalContactIcon id={contact.id} />
                      </span>
                      <span>
                        <small>{contact.network} · {contact.role}</small>
                        <strong>{contact.handle}</strong>
                      </span>
                      <ArrowSquareOut aria-hidden="true" size={14} />
                    </a>
                  ))}
                  <a
                    className="web-contact-chip"
                    href={SUPPORT_TICKET_URL}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span className="web-contact-chip-icon">
                      <GithubLogo aria-hidden="true" size={16} />
                    </span>
                    <span>
                      <small>GitHub · Reportar bug</small>
                      <strong>Abrir ticket oficial</strong>
                    </span>
                    <ArrowSquareOut aria-hidden="true" size={14} />
                  </a>
                  <a className="web-contact-chip" href={SUPPORT_MAILTO_URL}>
                    <span className="web-contact-chip-icon">
                      <EnvelopeSimple aria-hidden="true" size={16} weight="duotone" />
                    </span>
                    <span>
                      <small>Atendimento direto</small>
                      <strong>Enviar e-mail de suporte</strong>
                    </span>
                    <ArrowSquareOut aria-hidden="true" size={14} />
                  </a>
                </div>
              </div>

              <div className="web-pix-secondary-card">
                <div className="web-pix-secondary-copy">
                  <span className="web-pix-secondary-kicker">
                    <Heart aria-hidden="true" size={15} weight="fill" />
                    Apoio voluntário via Pix (opcional)
                  </span>
                  <h3>{PIX_SUPPORT_HEADING}</h3>
                  <p>{PIX_SUPPORT_COPY}</p>
                  <p className="web-pix-key-line">
                    Chave Pix (aleatória): <code>{PIX_KEY}</code>
                  </p>
                  <div className="web-pix-secondary-actions">
                    <button
                      className="web-primary-button web-btn-compact"
                      onClick={() => { void handleCopyPix(PIX_KEY, 'key') }}
                      type="button"
                    >
                      {copiedPix === 'key' ? <Check aria-hidden="true" size={15} /> : <Copy aria-hidden="true" size={15} />}
                      {copiedPix === 'key' ? 'Chave copiada!' : 'Copiar chave Pix'}
                    </button>
                    <button
                      className="web-secondary-button web-btn-compact"
                      onClick={() => { void handleCopyPix(PIX_COPY_PASTE, 'brcode') }}
                      type="button"
                    >
                      {copiedPix === 'brcode' ? <Check aria-hidden="true" size={15} /> : <Copy aria-hidden="true" size={15} />}
                      {copiedPix === 'brcode' ? 'Código copiado!' : 'Pix Copia e Cola'}
                    </button>
                  </div>
                </div>
                <img
                  src={PIX_QR_SRC}
                  alt="QR Code Pix para apoiar o ResumoSelect"
                  width={136}
                  height={136}
                  className="web-pix-qr-img"
                />
              </div>
            </div>
          )}
        </section>

        <section className="web-account-footer">
          <span>
            <LockKey aria-hidden="true" size={16} />
            Conta protegida pelo Supabase Auth · Desenvolvido por {AUTHOR_HANDLE}
          </span>
          <button onClick={() => { void handleSignOut() }} type="button">
            <SignOut aria-hidden="true" size={16} />
            Sair da conta
          </button>
        </section>
      </main>
    )
  }

  if ((route.name === 'metrics' || route.name === 'admin') && session) {
    return (
      <AdminPanel
        userEmail={session.user.email ?? null}
        isAdmin={isCreatorAdmin}
        initialTab={route.name === 'metrics' ? 'metrics' : adminInitialTab}
        onSignOut={() => { void handleSignOut() }}
      />
    )
  }

  return (
    <div className="web-portal-shell">
      {renderHeader()}
      {route.name === 'auth' || !session ? renderAuth() : renderAccount()}
    </div>
  )
}
