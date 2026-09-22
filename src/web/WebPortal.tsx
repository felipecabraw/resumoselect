import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowRight, CheckCircle, ClockCountdown, LockKey, SignOut, UserCircle } from '@phosphor-icons/react'
import { v7 as uuid } from 'uuid'

import { LandingPage } from '../landing/LandingPage'
import { SubscriptionAccountCard } from '../components/SubscriptionAccountCard'
import { getSupabaseClient, getSupabaseRecoveryClient } from '../lib/supabase'
import { parseEntitlementStatus } from '../lib/accessStatus'
import { createGoogleAuthCallbackRunner, hasGoogleAuthCallbackCode, hasPasswordRecoveryCallback, startGoogleAuth, type GoogleAuthClient } from '../lib/googleAuth'
import { validatePasswordChange } from '../lib/authRecovery'
import { buildWebAuthCallbackUrl } from '../lib/webPortal'
import { PaymentService, type CheckoutSnapshot } from '../lib/payments'
import { SubscriptionService, type OneTimePaymentSummary, type SubscriptionSummary } from '../lib/subscriptions'
import { WebAuthCard } from './WebAuthCard'
import { parseWebRoute, type WebPlan } from './routes'
import { WebCheckout } from './WebCheckout'
import { AnnualPaymentStatus } from './AnnualPaymentStatus'
import { isLifetimeAccessState } from './access'
import './web.css'
import '@fontsource-variable/geist'

type Session = {
  user: { id: string; email?: string; user_metadata?: Record<string, unknown> }
}

type Access = {
  state: string
  expiresAt: string | null
}

function dateLabel(value: string | null): string | null {
  if (!value) return null
  return new Date(value).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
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
    access_status_failed: 'Não foi possível verificar o acesso agora.',
    invalid_server_response: 'O servidor retornou uma resposta inválida. Tente novamente.',
    payments_disabled: 'Os pagamentos estão indisponíveis temporariamente. Tente novamente em alguns instantes.',
    checkout_creation_failed: 'Não foi possível preparar o checkout. Tente novamente em alguns instantes.',
    checkout_order_not_found: 'Não encontramos essa tentativa de pagamento. Inicie uma nova compra.',
    checkout_status_failed: 'Não foi possível consultar o pagamento. Tente novamente em alguns instantes.',
    invalid_user_token: 'Sua sessão expirou. Entre novamente para continuar.',
    invalid_card_token: 'Preencha novamente os dados seguros do cartão.',
    active_subscription_exists: 'Sua assinatura mensal já está ativa nesta conta.',
    invalid_payment_payer: 'Confira os dados de identificação do pagador.',
    mercado_pago_test_credentials_required: 'O Mercado Pago está usando uma credencial de produção no ambiente de teste. Configure as credenciais de teste.',
    subscription_not_found: 'Nenhuma assinatura mensal foi encontrada nesta conta.',
    subscription_not_cancellable: 'Esta assinatura não pode mais ser cancelada.',
    subscription_status_failed: 'Não foi possível atualizar o status da conta. Tente novamente em alguns instantes.',
    subscription_cancellation_failed: 'Não foi possível pausar a renovação agora.',
    subscription_resume_failed: 'Não foi possível reativar a assinatura agora.',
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

function routeToHash(
  name: 'home' | 'auth' | 'checkout' | 'account',
  plan: WebPlan | null = null,
  orderId: string | undefined = undefined,
) {
  if (name === 'home') return '#/inicio'
  if (name === 'account') return '#/conta'
  const orderQuery = orderId ? `&order=${orderId}` : ''
  if (name === 'checkout') return `#/assinar?plan=${plan ?? 'monthly'}${orderQuery}`
  return plan ? `#/entrar?next=assinar&plan=${plan}${orderQuery}` : '#/entrar'
}

function accessLabel(access: Access | null): string {
  if (!access) return 'Verificando acesso'
  if (access.state === 'active') return 'Assinatura ativa'
  if (access.state === 'trialing') return 'Período gratuito ativo'
  if (access.state === 'grace') return 'Pagamento em regularização'
  if (access.state === 'expired') return 'Acesso expirado'
  if (access.state === 'founder' || access.state === 'owner') return 'Acesso vitalício'
  return 'Conta ResumoSelect'
}

export function WebPortal() {
  const supabase = useMemo(() => getSupabaseClient(), [])
  const recoverySupabase = useMemo(() => getSupabaseRecoveryClient(), [])
  const runGoogleAuthCallback = useMemo(
    () => createGoogleAuthCallbackRunner(supabase as unknown as GoogleAuthClient),
    [supabase],
  )
  const paymentService = useMemo(() => new PaymentService(), [])
  const subscriptionService = useMemo(() => new SubscriptionService(), [])
  const [route, setRoute] = useState(() => {
    const parsed = parseWebRoute(window.location.hash)
    return window.location.pathname === '/auth/callback' && parsed.name === 'home'
      ? { name: 'callback' as const, plan: null }
      : parsed
  })
  const [session, setSession] = useState<Session | null>(null)
  const [access, setAccess] = useState<Access | null>(null)
  const [subscription, setSubscription] = useState<SubscriptionSummary | null>(null)
  const [annualPayment, setAnnualPayment] = useState<OneTimePaymentSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [googleBusy, setGoogleBusy] = useState(false)
  const [authMode, setAuthMode] = useState<'signIn' | 'signUp' | 'requestReset' | 'updatePassword' | 'confirmEmail'>(() => (
    window.location.hash.startsWith('#/criar-conta') ? 'signUp' : 'signIn'
  ))
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [checkoutSnapshot, setCheckoutSnapshot] = useState<CheckoutSnapshot | null>(null)

  const navigate = useCallback((hash: string) => {
    window.location.hash = hash.replace(/^#?/, '#')
  }, [])

  const refreshAccount = useCallback(async () => {
    const { data, error: sessionError } = await supabase.auth.getSession()
    if (sessionError) throw sessionError
    const currentSession = data.session as Session | null
    setSession(currentSession)
    if (!currentSession) {
      setAccess(null)
      setSubscription(null)
      setAnnualPayment(null)
      return null
    }
    const { data: entitlement, error: entitlementError } = await supabase
      .schema('commercial')
      .from('entitlements')
      .select('state, valid_until, grace_until')
      .maybeSingle()
    if (entitlementError) throw entitlementError
    if (entitlement) {
      const current = parseEntitlementStatus(entitlement)
      setAccess({ state: current.state, expiresAt: current.expiresAt })
    } else {
      const { data: trial, error: trialError } = await supabase.functions.invoke('start-trial', {
        body: { requestId: uuid() },
      })
      if (trialError) throw trialError
      setAccess({
        state: typeof trial?.state === 'string' ? trial.state : 'unknown',
        expiresAt: typeof trial?.ends_at === 'string'
          ? trial.ends_at
          : typeof trial?.expires_at === 'string'
            ? trial.expires_at
            : null,
      })
    }
    let billing = await subscriptionService.billingStatus()
    if (billing.oneTimePayment) {
      try {
        const annualStatus = await paymentService.status(billing.oneTimePayment.orderId)
        if (annualStatus.status !== 'approved') {
          const { data: reconciledEntitlement, error: reconciledEntitlementError } = await supabase
            .schema('commercial')
            .from('entitlements')
            .select('state, valid_until, grace_until')
            .maybeSingle()
          if (reconciledEntitlementError) throw reconciledEntitlementError
          if (reconciledEntitlement) {
            const reconciled = parseEntitlementStatus(reconciledEntitlement)
            setAccess({ state: reconciled.state, expiresAt: reconciled.expiresAt })
          }
          billing = await subscriptionService.billingStatus()
        }
      } catch {
        // A pending provider reconciliation must not prevent account access.
      }
    }
    setSubscription(billing.subscription)
    setAnnualPayment(billing.oneTimePayment)
    return billing.subscription
  }, [paymentService, subscriptionService, supabase])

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
        setMessage('Conta criada. Digite o código enviado ao seu e-mail para liberar o acesso.')
        return
      }
      setConfirmationEmail(null)
      setSession(result.data.session as Session)
      await refreshAccount()
      navigate(route.plan ? routeToHash('checkout', route.plan, route.orderId) : routeToHash('account'))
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
  }, [authMode, navigate, refreshAccount, route.orderId, route.plan, supabase])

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
      navigate(route.plan ? routeToHash('checkout', route.plan, route.orderId) : routeToHash('account'))
    } catch (reason) {
      setError(webAuthErrorMessage(reason, 'Não foi possível confirmar o e-mail.'))
    } finally {
      setBusy(false)
    }
  }, [navigate, refreshAccount, route.orderId, route.plan, supabase])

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
      setAccess(null)
      setSubscription(null)
      setAnnualPayment(null)
      navigate(routeToHash('home'))
    } finally {
      setBusy(false)
    }
  }, [navigate, supabase])

  const handleCheckoutComplete = useCallback(async (orderId: string) => {
    try {
      const snapshot = await paymentService.status(orderId)
      setCheckoutSnapshot(snapshot)
      await refreshAccount()
      if (snapshot.status === 'approved') navigate(routeToHash('account'))
    } catch (reason) {
      throw new Error(webAuthErrorMessage(reason, 'Não foi possível atualizar o status do pagamento.'), { cause: reason })
    }
  }, [navigate, paymentService, refreshAccount])

  const handleCheckPendingAnnual = useCallback(async () => {
    if (!checkoutSnapshot || checkoutSnapshot.status !== 'pending' || checkoutSnapshot.productCode !== 'resumoselect_pro_365d') return
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const next = await paymentService.status(checkoutSnapshot.orderId)
      setCheckoutSnapshot(next)
      await refreshAccount()
      if (next.status === 'approved') {
        setMessage('Pagamento anual aprovado. Seu acesso foi atualizado.')
      } else if (next.status !== 'pending') {
        setMessage('O pagamento anual não está mais pendente. Confira o status informado pelo servidor.')
      } else {
        setMessage('O pagamento anual ainda está em análise. Tente verificar novamente em instantes.')
      }
    } catch (reason) {
      setError(webAuthErrorMessage(reason, 'Não foi possível consultar o pagamento anual.'))
    } finally {
      setBusy(false)
    }
  }, [checkoutSnapshot, paymentService, refreshAccount])

  const handleCancel = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const next = await subscriptionService.cancel()
      setSubscription(next)
      setMessage('Renovação pausada. Você pode reativar o mensal enquanto o acesso estiver vigente.')
    } catch (reason) {
      setError(webAuthErrorMessage(reason, 'Não foi possível pausar a renovação.'))
    } finally {
      setBusy(false)
    }
  }, [subscriptionService])

  const handleResume = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const next = await subscriptionService.resume()
      setSubscription(next)
      setMessage('Assinatura mensal reativada. A próxima cobrança está programada.')
    } catch (reason) {
      setError(webAuthErrorMessage(reason, 'Não foi possível reativar a assinatura.'))
    } finally {
      setBusy(false)
    }
  }, [subscriptionService])

  if (route.name === 'home') return <LandingPage />
  if (route.name === 'notFound') return <main className="public-article"><h1>Página não encontrada</h1><p>Confira o endereço ou volte ao início.</p><a href="/">Voltar ao início</a></main>
  const callbackPending = window.location.pathname === '/auth/callback'
    && (hasGoogleAuthCallbackCode() || hasPasswordRecoveryCallback())
  if (loading || route.name === 'callback' || callbackPending) {
    if (!loading && error) {
      return <main className="web-page web-loading-page"><strong>Não foi possível concluir o login</strong><p className="web-form-error" role="alert">{error}</p><a className="web-secondary-button" href="#/entrar">Voltar para entrar</a></main>
    }
    return <main className="web-page web-loading-page"><img src="/app-icon.png" alt="" width="48" height="48" /><strong>Preparando sua conta…</strong></main>
  }

  const renderHeader = () => (
    <header className="web-portal-header">
      <a className="web-portal-brand" href="#/inicio">
        <img src="/app-icon.png" alt="" width="34" height="34" />
        <span><strong>ResumoSelect</strong><small>Área segura</small></span>
      </a>
      <nav aria-label="Área da conta">
        <a href="#/inicio">Início</a>
        {session ? <a className="web-header-account" href="#/conta"><UserCircle aria-hidden="true" size={17} />Minha conta</a> : <a href="#/entrar">Entrar</a>}
      </nav>
    </header>
  )

  const renderAuth = () => (
    <main className="web-page web-auth-page">
      <div className="web-auth-aside">
        <span className="web-eyebrow">A mesma conta em todos os lugares</span>
        <h1>Seu resumo acompanha seu acesso.</h1>
        <p>Crie a conta no aplicativo ou no site. O plano, o pagamento e a licença ficam sincronizados pelo mesmo perfil.</p>
        <div><CheckCircle aria-hidden="true" size={18} weight="duotone" />7 dias grátis para começar</div>
        <div><LockKey aria-hidden="true" size={18} weight="duotone" />Pagamento processado com segurança</div>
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
          const planQuery = route.plan
            ? `?next=assinar&plan=${route.plan}${route.orderId ? `&order=${route.orderId}` : ''}`
            : ''
          navigate(nextMode === 'signUp' ? `#/criar-conta${planQuery}` : `#/entrar${planQuery}`)
        }}
        onResetPassword={handlePasswordResetRequest}
        onResendConfirmation={handleResendConfirmation}
        onSubmit={handleAuthSubmit}
        onUpdatePassword={handlePasswordUpdate}
      />
    </main>
  )

  const renderAccount = () => (
    <main className="web-page web-account-page">
      <section className="web-account-hero">
        <span className="web-eyebrow">Área da conta</span>
        <h1>Olá, {typeof session?.user.user_metadata?.full_name === 'string' ? session.user.user_metadata.full_name.split(' ')[0] : session?.user.email?.split('@')[0] ?? 'estudante'}.</h1>
        <p>{access?.state === 'trialing' && access.expiresAt
          ? `Seu período gratuito está ativo até ${dateLabel(access.expiresAt)}.`
          : `${accessLabel(access)}. Seu acesso é atualizado pelo servidor.`}</p>
      </section>

      <section className="web-account-content" aria-labelledby="web-account-status-title">
        <div className="web-account-section-heading"><span className="web-eyebrow">Status atual</span><h2 id="web-account-status-title">Acompanhe seu plano</h2></div>
        {isLifetimeAccessState(access?.state) && (
          <div className="web-account-lifetime" role="status">
            <div className="web-account-lifetime-heading">
              <div className="web-account-lifetime-icon"><CheckCircle aria-hidden="true" size={25} weight="duotone" /></div>
              <div>
                <span>Licença permanente</span>
                <h3>Acesso vitalício</h3>
                <p>{access?.state === 'founder'
                  ? 'Sua licença de fundador está ativa. Todos os recursos permanecem liberados, sem cobrança recorrente.'
                  : 'Sua licença do criador está ativa. Todos os recursos permanecem liberados, sem cobrança recorrente.'}</p>
              </div>
            </div>
            <div className="web-account-lifetime-details">
              <div><span>Plano</span><strong>{access?.state === 'founder' ? 'Fundador' : 'Criador'}</strong></div>
              <div><span>Cobrança</span><strong>Nenhuma</strong></div>
              <div><span>Status</span><strong>Ativo</strong></div>
            </div>
          </div>
        )}
        {subscription && (
          <SubscriptionAccountCard
            busy={busy}
            checkoutState={{ plan: 'annual', phase: checkoutSnapshot?.status === 'pending' ? 'payment_pending' : 'idle', message: null }}
            onCancel={handleCancel}
            onChooseAnnual={async () => navigate(routeToHash('checkout', 'annual'))}
            onResume={handleResume}
            subscription={subscription}
          />
        )}
        {annualPayment && (
          <AnnualPaymentStatus
            onChooseMonthly={() => navigate(routeToHash('checkout', 'monthly'))}
            payment={annualPayment}
          />
        )}
        {checkoutSnapshot?.status === 'pending'
          && checkoutSnapshot.productCode === 'resumoselect_pro_365d'
          && !annualPayment && (
          <article className="web-annual-payment-pending" aria-labelledby="web-annual-payment-pending-title" role="status">
            <div className="web-annual-payment-heading">
              <span className="web-annual-payment-icon" aria-hidden="true"><ClockCountdown size={22} weight="duotone" /></span>
              <div>
                <span className="web-eyebrow">ResumoSelect Pro</span>
                <h3 id="web-annual-payment-pending-title">Pagamento anual em análise</h3>
                <p>O Mercado Pago ainda não confirmou este pagamento. Não refaça a compra enquanto o status estiver pendente.</p>
              </div>
            </div>
            <button className="web-secondary-button web-annual-payment-action" disabled={busy} onClick={() => { void handleCheckPendingAnnual() }} type="button">
              {busy ? 'Consultando pagamento…' : 'Verificar pagamento'}
            </button>
          </article>
        )}
        {!isLifetimeAccessState(access?.state) && !subscription && !annualPayment && (
          <div className="web-account-empty">
            <strong>Você ainda não tem uma assinatura ativa.</strong>
            <p>Escolha o período que combina com a sua rotina.</p>
            <div><button className="web-primary-button" onClick={() => navigate(routeToHash('checkout', 'monthly'))} type="button">Assinar mensal <ArrowRight aria-hidden="true" size={17} /></button><button className="web-secondary-button" onClick={() => navigate(routeToHash('checkout', 'annual'))} type="button">Escolher anual</button></div>
          </div>
        )}
        {message && <p className="web-inline-message" role="status">{message}</p>}
        {error && <p className="web-form-error" role="alert">{error}</p>}
      </section>
      <section className="web-account-footer"><span><LockKey aria-hidden="true" size={16} />Conta protegida pelo Supabase Auth</span><button onClick={() => { void handleSignOut() }} type="button"><SignOut aria-hidden="true" size={16} />Sair da conta</button></section>
    </main>
  )

  const renderCheckout = () => (
    session?.user.email ? (
      <WebCheckout
        email={session.user.email}
        onBack={() => navigate(routeToHash('account'))}
        onComplete={handleCheckoutComplete}
        orderId={route.orderId}
        paymentService={paymentService}
        plan={route.plan ?? 'monthly'}
      />
    ) : renderAuth()
  )

  return <div className="web-portal-shell">{renderHeader()}{route.name === 'auth' ? renderAuth() : route.name === 'checkout' ? renderCheckout() : renderAccount()}</div>
}
