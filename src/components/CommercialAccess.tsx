import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Check,
  CheckCircle,
  CircleNotch,
  ClockCountdown,
  CreditCard,
  LockKey,
  ShieldCheck,
  UserCircle,
  WarningCircle,
  X,
} from '@phosphor-icons/react'

import type { CommercialAccessSnapshot } from '../lib/commercialAccess'
import { validatePasswordChange } from '../lib/authRecovery'
import type {
  CheckoutUiState,
  MonthlyCheckoutIntent,
  PaymentPlan,
} from '../lib/payments'
import type { SubscriptionSummary } from '../lib/subscriptions'
import { MonthlyCardCheckout } from './MonthlyCardCheckout'
import { SubscriptionAccountCard } from './SubscriptionAccountCard'
import { GoogleWordmark } from './GoogleWordmark'

type Props = {
  access: CommercialAccessSnapshot
  open: boolean
  busy: boolean
  checkoutBusy?: boolean
  checkoutState?: CheckoutUiState
  monthlyIntent?: MonthlyCheckoutIntent | null
  subscription?: SubscriptionSummary | null
  subscriptionBusy?: boolean
  hasPendingCheckout: boolean
  message: string | null
  onClose: () => void
  onOpen: () => void
  onOpenWebPortal?: (route?: string) => Promise<void> | void
  onRefresh: () => Promise<void>
  onPurchase: (plan: PaymentPlan) => Promise<void>
  onAuthorizeMonthly?: (cardTokenId: string) => Promise<void>
  onCancelMonthly?: () => void
  onCancelSubscription?: () => Promise<void>
  onResumeSubscription?: () => Promise<void>
  onChooseAnnual?: () => Promise<void>
  onCheckPayment: () => Promise<void>
  onSignIn: (email: string, password: string) => Promise<void>
  onRequestPasswordReset?: (email: string) => Promise<void>
  onUpdatePassword?: (password: string, confirmation: string) => Promise<void>
  onGoogleSignIn?: () => Promise<void>
  googleBusy?: boolean
  onSignUp: (fullName: string, email: string, password: string) => Promise<void>
  confirmationEmail: string | null
  onCancelConfirmation: () => void
  onResendConfirmation: (email: string) => Promise<void>
  onVerifyEmail: (email: string, token: string) => Promise<void>
  onSignOut: () => Promise<void>
  passwordRecovery?: boolean
}

const IDLE_CHECKOUT: CheckoutUiState = { plan: null, phase: 'idle', message: null }
const NOOP_ASYNC = async () => undefined

const labels = {
  loading: 'Verificando acesso',
  trialing: 'Período gratuito ativo',
  active: 'Assinatura ativa',
  grace: 'Pagamento em regularização',
  founder: 'Licença vitalícia de fundador',
  launch_free: 'Acesso gratuito de lançamento',
  expired: 'Somente leitura',
  offline_unverified: 'Entre para editar',
  owner: 'Licença do criador',
} as const

export function CommercialAccess({
  access,
  open,
  busy,
  checkoutState = IDLE_CHECKOUT,
  monthlyIntent = null,
  subscription = null,
  subscriptionBusy = false,
  hasPendingCheckout,
  message,
  onClose,
  onOpen,
  onOpenWebPortal,
  onRefresh,
  onPurchase,
  onAuthorizeMonthly = NOOP_ASYNC,
  onCancelMonthly = () => undefined,
  onCancelSubscription = NOOP_ASYNC,
  onResumeSubscription = NOOP_ASYNC,
  onChooseAnnual = NOOP_ASYNC,
  onCheckPayment,
  onSignIn,
  onRequestPasswordReset = NOOP_ASYNC,
  onUpdatePassword = NOOP_ASYNC,
  onGoogleSignIn,
  googleBusy = false,
  onSignUp,
  confirmationEmail,
  onCancelConfirmation,
  onResendConfirmation,
  onVerifyEmail,
  onSignOut,
  passwordRecovery = false,
}: Props) {
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmationCode, setConfirmationCode] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [signUpError, setSignUpError] = useState<string | null>(null)
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(false)
  const [showPlans, setShowPlans] = useState(false)
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const fullAccess = access.capabilities.edit
  const checkoutInFlight = ['preparing', 'authorizing', 'verifying', 'payment_pending'].includes(checkoutState.phase)
  const monthlyPreparing = checkoutState.plan === 'monthly' && checkoutState.phase === 'preparing'
  const annualPreparing = checkoutState.plan === 'annual' && checkoutState.phase === 'preparing'
  const monthlyCardVisible = checkoutState.plan === 'monthly'
    && monthlyIntent !== null
    && ['collecting_card', 'authorizing'].includes(checkoutState.phase)
  const showPaymentStatus = ['payment_pending', 'approved', 'rejected', 'error']
    .includes(checkoutState.phase)
  const managedSubscription = subscription?.lifecycle === 'ended' ? null : subscription
  const localOfflineMode = access.errorCode === 'supabase_disabled_for_local_development'
  const lifetimeAccess = access.state === 'owner' || access.state === 'founder'
  const subscriptionRequired = Boolean(
    access.userId
      && access.state === 'expired'
      && !localOfflineMode
      && !lifetimeAccess,
  )
  const canManageSubscription = Boolean(
    access.userId && !localOfflineMode && !lifetimeAccess,
  )
  const closeDialog = useCallback(() => {
    setShowPlans(false)
    onClose()
  }, [onClose])
  const signOut = useCallback(() => {
    setShowPlans(false)
    void onSignOut()
  }, [onSignOut])
  const onOpenRef = useRef(onOpen)

  useEffect(() => {
    onOpenRef.current = onOpen
  }, [onOpen])

  useEffect(() => {
    if (!open) return
    const previousFocus = document.activeElement as HTMLElement | null
    requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLElement>('input, button')?.focus())
    const handleKeyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy && !subscriptionRequired) {
        closeDialog()
        return
      }
      if (event.key !== 'Tab' || !dialogRef.current) return
      const items = [...dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled)',
      )]
      const first = items[0]
      const last = items.at(-1)
      if (!first || !last) return
      if (event.shiftKey && document.activeElement === first) {
        last.focus()
        event.preventDefault()
      } else if (!event.shiftKey && document.activeElement === last) {
        first.focus()
        event.preventDefault()
      }
    }
    window.addEventListener('keydown', handleKeyboard)
    return () => {
      window.removeEventListener('keydown', handleKeyboard)
      previousFocus?.focus()
    }
  }, [busy, closeDialog, open, subscriptionRequired])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (mode === 'signIn') {
      setSignUpError(null)
      await onSignIn(email, password)
      return
    }
    const validation = validatePasswordChange(password, passwordConfirmation)
    if (validation) {
      setSignUpError(validation.message)
      return
    }
    setSignUpError(null)
    await onSignUp(fullName, email, password)
  }

  const detail = localOfflineMode
    ? 'Modo local ativo. O Supabase est\u00e1 temporariamente desconectado e todos os recursos locais est\u00e3o liberados.'
    : access.state === 'founder'
    ? 'Sua licença vitalícia concedida durante a fase inicial permanece ativa.'
    : access.state === 'launch_free'
      ? 'Seu acesso promocional continua ativo nesta conta.'
    : access.state === 'trialing' && access.expiresAt
    ? `Gratuito até ${new Date(access.expiresAt).toLocaleDateString('pt-BR')}`
    : access.state === 'active' && access.expiresAt
      ? `Assinatura válida até ${new Date(access.expiresAt).toLocaleDateString('pt-BR')}`
      : access.state === 'grace' && access.expiresAt
        ? `Pagamento em regularização até ${new Date(access.expiresAt).toLocaleDateString('pt-BR')}`
    : access.state === 'expired'
      ? 'Seus documentos continuam disponíveis para leitura, backup e exportação.'
      : access.offline && fullAccess
        ? 'Licença offline verificada neste computador.'
        : fullAccess
          ? 'Criação, captura e edição liberadas.'
          : 'Crie sua conta e teste todos os recursos grátis por 7 dias.'

  useEffect(() => {
    if (subscriptionRequired && !open) onOpenRef.current()
  }, [open, subscriptionRequired])

  const dialogTitle = subscriptionRequired ? 'Continue utilizando o ResumoSelect Pro' : labels[access.state]
  const dialogCopy = subscriptionRequired
    ? 'Seu teste terminou. Seus resumos seguem disponíveis para leitura, backup e exportação. Assine para voltar a criar, capturar e editar.'
    : detail

  return (
    <>
      <section className={`access-strip ${fullAccess ? 'is-active' : 'is-limited'}`} aria-live="polite">
        <span className="access-status-mark" aria-hidden="true">
          {fullAccess
            ? <CheckCircle size={17} weight="duotone" />
            : <LockKey size={17} weight="duotone" />}
        </span>
        <div>
          <strong>{labels[access.state]}</strong>
          <span>{detail}</span>
        </div>
        <div className="access-strip-actions">
          {access.userId && (
            <button className="access-link" disabled={busy} onClick={() => { void onRefresh() }}>
              <span>Atualizar status</span>
            </button>
          )}
          <button className="access-button" onClick={onOpen}>
            <UserCircle aria-hidden="true" size={16} weight="duotone" />
            {localOfflineMode ? 'Modo local' : access.userId ? 'Minha conta' : 'Entrar'}
            <ArrowRight aria-hidden="true" size={15} weight="bold" />
          </button>
        </div>
      </section>

      {open && (
        <div className="dialog-layer" role="presentation" onMouseDown={subscriptionRequired ? undefined : closeDialog}>
          <div
            ref={dialogRef}
            className={`app-dialog access-dialog${subscriptionRequired ? ' is-blocking' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="access-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="dialog-header">
              <div className="access-dialog-title">
                <img className="access-dialog-logo" src="/app-icon.png" alt="" width="46" height="46" />
                <div>
                <span className="dialog-kicker">ResumoSelect Pro</span>
                <h2 id="access-title">{dialogTitle}</h2>
                </div>
              </div>
              {!subscriptionRequired && <button className="icon-button" onClick={closeDialog} aria-label="Fechar"><X aria-hidden="true" size={17} weight="bold" /></button>}
            </div>

            <p className={`dialog-copy${subscriptionRequired ? ' access-blocking-copy' : ''}`}>{dialogCopy}</p>
            {!localOfflineMode && !access.userId && (
              <p className="access-trial-copy">
                Teste por 7 dias grátis. Crie sua conta para começar.
              </p>
            )}

            {(subscriptionRequired || (canManageSubscription && showPlans)) && (
              <section className="access-plan-section" aria-labelledby="access-plan-title" data-checkout-layout>
                <div className="access-plan-heading">
                  <div className="access-plan-heading-row">
                    <span>Planos e assinatura</span>
                    <span className="access-plan-secure"><ShieldCheck aria-hidden="true" size={14} weight="duotone" /> Compra protegida</span>
                  </div>
                  <strong id="access-plan-title">Selecione o melhor período para você</strong>
                  <p>Abra o portal seguro para escolher o plano e concluir o pagamento sem expor os dados do cartão ao aplicativo.</p>
                </div>
                {managedSubscription ? (
                  <SubscriptionAccountCard
                    busy={subscriptionBusy}
                    checkoutState={checkoutState}
                    onCancel={onCancelSubscription}
                    onChooseAnnual={onChooseAnnual}
                    onResume={onResumeSubscription}
                    subscription={managedSubscription}
                  />
                ) : monthlyCardVisible ? (
                  <MonthlyCardCheckout
                    authorizing={checkoutState.phase === 'authorizing'}
                    environment={monthlyIntent.environment}
                    onAuthorize={onAuthorizeMonthly}
                    onCancel={onCancelMonthly}
                    payerEmail={monthlyIntent.payerEmail}
                    publicKey={monthlyIntent.publicKey}
                  />
                ) : <div className="access-plan-grid">
                  <article className="access-plan-card">
                    <div className="access-plan-card-top">
                      <span>Mensal</span>
                      <span className="access-plan-fit">Flexível</span>
                    </div>
                    <strong><small>R$</small> 19,90</strong>
                    <small className="access-plan-period">por mês <span>·</span> cobrança recorrente no cartão</small>
                    <ul className="access-plan-benefits">
                      <li><Check aria-hidden="true" size={14} weight="bold" /> Acesso contínuo enquanto assinar</li>
                      <li><Check aria-hidden="true" size={14} weight="bold" /> Cancele quando quiser</li>
                    </ul>
                    <button disabled={checkoutInFlight} onClick={() => { void onPurchase('monthly') }} type="button">
                      {monthlyPreparing ? <><CircleNotch className="access-button-spinner" aria-hidden="true" size={15} weight="bold" /> Preparando pagamento…</> : 'Assinar plano mensal'}
                    </button>
                  </article>
                  <article className="is-featured">
                    <div className="access-plan-card-top">
                      <span className="access-plan-recommendation">Recomendado</span>
                      <span className="access-plan-fit">12 meses</span>
                    </div>
                    <strong><small>R$</small> 159,90</strong>
                    <small className="access-plan-period">pagamento único <span>·</span> em até 12x no cartão</small>
                    <div className="access-plan-saving">Economize R$ 78,90 no ano</div>
                    <ul className="access-plan-benefits">
                      <li><Check aria-hidden="true" size={14} weight="bold" /> 365 dias de acesso</li>
                      <li><Check aria-hidden="true" size={14} weight="bold" /> Sem renovação automática.</li>
                    </ul>
                    <button disabled={checkoutInFlight} onClick={() => { void onPurchase('annual') }} type="button">
                      {annualPreparing ? <><CircleNotch className="access-button-spinner" aria-hidden="true" size={15} weight="bold" /> Abrindo checkout…</> : 'Comprar plano anual'}
                    </button>
                  </article>
                </div>}
                {!managedSubscription && <div className="access-plan-trust">
                  <span className="access-plan-trust-icon" aria-hidden="true"><CreditCard size={17} weight="duotone" /></span>
                  <span><strong>Pagamento dentro do portal web seguro.</strong><small>O ResumoSelect não recebe nem armazena os dados do cartão.</small></span>
                </div>}
                {!managedSubscription && showPaymentStatus && (
                  <div className={`payment-status-panel is-${checkoutState.phase}`} role="status" aria-live="polite">
                    <span className="payment-status-icon" aria-hidden="true">
                      {checkoutState.phase === 'approved'
                        ? <CheckCircle size={24} weight="duotone" />
                        : checkoutState.phase === 'payment_pending'
                          ? <ClockCountdown size={24} weight="duotone" />
                          : <WarningCircle size={24} weight="duotone" />}
                    </span>
                    <div>
                      <strong>
                        {checkoutState.phase === 'approved'
                          ? 'Pagamento aprovado'
                          : checkoutState.phase === 'payment_pending'
                            ? 'Assinatura autorizada'
                            : checkoutState.phase === 'rejected'
                              ? 'Pagamento não aprovado'
                              : 'Não foi possível concluir agora'}
                      </strong>
                      <p>{checkoutState.message}</p>
                    </div>
                  </div>
                )}
                {hasPendingCheckout && (!managedSubscription || managedSubscription.lifecycle === 'awaiting_first_charge') && (
                  <button
                    className="secondary-button access-check-payment"
                    disabled={checkoutState.phase === 'verifying'}
                    onClick={() => { void onCheckPayment() }}
                    type="button"
                  >
                    {checkoutState.phase === 'verifying' ? 'Verificando pagamento…' : 'Verificar agora'}
                  </button>
                )}
              </section>
            )}

            {localOfflineMode ? (
              <div className="access-account-actions">
                <button className="confirm-button" onClick={closeDialog} type="button">
                  Continuar no aplicativo
                </button>
              </div>
            ) : passwordRecovery ? (
              <form
                className="access-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  void onUpdatePassword(password, passwordConfirmation)
                }}
              >
                <p className="access-confirmation-copy">Escolha uma nova senha para recuperar o acesso à sua conta.</p>
                <label className="field-group">
                  <span>Nova senha</span>
                  <input
                    autoComplete="new-password"
                    minLength={8}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    type="password"
                    value={password}
                  />
                </label>
                <label className="field-group">
                  <span>Confirme a nova senha</span>
                  <input
                    autoComplete="new-password"
                    minLength={8}
                    onChange={(event) => setPasswordConfirmation(event.target.value)}
                    required
                    type="password"
                    value={passwordConfirmation}
                  />
                </label>
                <button className="confirm-button" disabled={busy} type="submit">
                  {busy ? 'Salvando…' : 'Salvar nova senha'}
                </button>
              </form>
            ) : passwordRecoveryMode ? (
              <form
                className="access-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  void onRequestPasswordReset(email)
                }}
              >
                <p className="access-confirmation-copy">Recupere o acesso à sua conta. Enviaremos instruções para o e-mail informado.</p>
                <label className="field-group">
                  <span>E-mail</span>
                  <input
                    autoComplete="email"
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    type="email"
                    value={email}
                  />
                </label>
                <button className="confirm-button" disabled={busy} type="submit">
                  {busy ? 'Enviando…' : 'Enviar instruções'}
                </button>
                <button className="access-link" disabled={busy} onClick={() => setPasswordRecoveryMode(false)} type="button">
                  Voltar para entrar
                </button>
              </form>
            ) : confirmationEmail ? (
              <form
                className="access-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  void onVerifyEmail(confirmationEmail, confirmationCode)
                }}
              >
                <p className="access-confirmation-copy">
                  Enviamos um código de 6 dígitos para <strong>{confirmationEmail}</strong>.
                  Digite-o abaixo para confirmar sua conta.
                </p>
                <label className="field-group">
                  <span>Código de confirmação</span>
                  <input
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    maxLength={6}
                    onChange={(event) => setConfirmationCode(event.target.value.replace(/\D/gu, ''))}
                    pattern="\d{6}"
                    placeholder="000000"
                    required
                    type="text"
                    value={confirmationCode}
                  />
                </label>
                <button className="confirm-button" disabled={busy || confirmationCode.length !== 6} type="submit">
                  {busy ? 'Verificando…' : 'Confirmar e iniciar'}
                </button>
                <div className="access-account-actions">
                  <button
                    className="secondary-button"
                    disabled={busy}
                    onClick={() => { void onResendConfirmation(confirmationEmail) }}
                    type="button"
                  >
                    Reenviar código
                  </button>
                  <button className="access-link" disabled={busy} onClick={onCancelConfirmation} type="button">
                    Usar outro e-mail
                  </button>
                </div>
              </form>
            ) : access.userId ? (
              <div className="access-account-actions">
                <button className="confirm-button" disabled={busy} onClick={() => { void onRefresh() }}>
                  Verificar novamente
                </button>
                {canManageSubscription && !subscriptionRequired && (
                  <button className="secondary-button" disabled={busy} onClick={() => setShowPlans((current) => !current)}>
                    {showPlans ? 'Voltar ao perfil' : 'Gerenciar assinatura'}
                  </button>
                )}
                {canManageSubscription && onOpenWebPortal && (
                  <button className="secondary-button access-web-portal" disabled={busy} onClick={() => { void onOpenWebPortal() }} type="button">
                    Gerenciar pagamentos no site
                  </button>
                )}
                {!subscriptionRequired && (
                  <button className="secondary-button" disabled={busy} onClick={signOut}>
                    Sair desta conta
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="access-form-intro">
                  <span>{mode === 'signIn' ? 'Acesso seguro' : 'Primeiro passo'}</span>
                  <strong>{mode === 'signIn' ? 'Entre para continuar seu fluxo' : 'Crie seu acesso em minutos'}</strong>
                  <p>{mode === 'signIn' ? 'Sincronize sua licença e mantenha o trabalho disponível.' : 'Comece com 7 dias gratuitos e evolua quando quiser.'}</p>
                </div>
                <div className="access-mode" role="tablist" aria-label="Acesso à conta">
                  <button
                    aria-selected={mode === 'signIn'}
                    className={mode === 'signIn' ? 'active' : ''}
                    onClick={() => { setMode('signIn'); setSignUpError(null) }}
                    role="tab"
                    type="button"
                  >
                    Entrar
                  </button>
                  <button
                    aria-selected={mode === 'signUp'}
                    className={mode === 'signUp' ? 'active' : ''}
                    onClick={() => { setMode('signUp'); setSignUpError(null) }}
                    role="tab"
                    type="button"
                  >
                    Criar conta
                  </button>
                </div>

                <form className="access-form" onSubmit={(event) => { void submit(event) }}>
                  {mode === 'signUp' && (
                    <label className="field-group">
                      <span>Nome completo</span>
                      <input
                        autoComplete="name"
                        maxLength={100}
                        minLength={2}
                        onChange={(event) => setFullName(event.target.value)}
                        required
                        type="text"
                        value={fullName}
                      />
                    </label>
                  )}
                  <label className="field-group">
                    <span>E-mail</span>
                    <input
                      autoComplete="email"
                      onChange={(event) => setEmail(event.target.value)}
                      required
                      type="email"
                      value={email}
                    />
                  </label>
                  <label className="field-group">
                    <span>Senha</span>
                    <input
                      autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
                      minLength={8}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                      type="password"
                      value={password}
                    />
                    {mode === 'signUp' && <small>Use pelo menos 8 caracteres.</small>}
                  </label>
                  {mode === 'signUp' && (
                    <label className="field-group">
                      <span>Confirmar senha</span>
                      <input
                        autoComplete="new-password"
                        minLength={8}
                        onChange={(event) => { setPasswordConfirmation(event.target.value); setSignUpError(null) }}
                        required
                        type="password"
                        value={passwordConfirmation}
                      />
                    </label>
                  )}
                  {signUpError && <p className="access-form-error" role="alert">{signUpError}</p>}
                  {mode === 'signIn' && (
                    <button className="access-link access-recovery-link" onClick={() => setPasswordRecoveryMode(true)} type="button">
                      Esqueci minha senha
                    </button>
                  )}
                  <button className="confirm-button" disabled={busy || (mode === 'signUp' && (password.length < 8 || password !== passwordConfirmation))} type="submit">
                  {busy ? 'Aguarde…' : mode === 'signIn' ? 'Entrar e verificar' : 'Criar conta gratuita'}
                  </button>
                </form>
                {onGoogleSignIn && (
                  <div className="access-google-login">
                    <span>ou</span>
                    <button
                      className="google-sign-in-button"
                      data-auth-provider="google"
                      disabled={busy || googleBusy}
                      onClick={() => { void onGoogleSignIn() }}
                      type="button"
                    >
                      {googleBusy ? 'Abrindo Google…' : <><span>Continuar com</span> <GoogleWordmark /></>}
                    </button>
                  </div>
                )}
              </>
            )}

            {message && <p className="access-message" role="status" aria-live="polite">{message}</p>}
            <small className="access-privacy">
              Seus resumos ficam neste computador. O ResumoSelect não solicita nem armazena CPF; se necessário, ele é informado somente no checkout do Mercado Pago.
            </small>
          </div>
        </div>
      )}
    </>
  )
}
