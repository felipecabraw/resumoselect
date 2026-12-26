import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Bell,
  ChartBar,
  Check,
  CheckCircle,
  Copy,
  DownloadSimple,
  Heart,
  LockKey,
  ShieldCheck,
  SignOut,
  UserCircle,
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
import { parseWebRoute } from './routes'
import './web.css'
import '@fontsource-variable/geist'

type Session = {
  user: { id: string; email?: string; user_metadata?: Record<string, unknown> }
}

const DOWNLOAD_URL = 'https://github.com/felipecabraw/resumoselect/releases/latest'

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
    void checkIsCreatorAdmin().then((verified) => {
      if (active && verified) setVerifiedAdminUserId(currentUserId)
    })
    return () => {
      active = false
    }
  }, [session])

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
        <div><CheckCircle aria-hidden="true" size={18} weight="duotone" />Cadastro gratuito, sem planos ou assinaturas</div>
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

  const renderAccount = () => (
    <main className="web-page web-account-page">
      <section className="web-account-hero">
        <span className="web-eyebrow">
          {isCreatorAdmin ? 'Área do aluno · Conta Criador (Admin)' : 'Área do aluno · Sincronização na nuvem'}
        </span>
        <h1>
          Olá,{' '}
          {typeof session?.user.user_metadata?.full_name === 'string'
            ? session.user.user_metadata.full_name.split(' ')[0]
            : session?.user.email?.split('@')[0] ?? 'estudante'}
          .
        </h1>
        <p>
          Sua conta está pronta para sincronizar resumos entre computadores no aplicativo Windows.
          O ResumoSelect é 100% gratuito sob Licença MIT, desenvolvido por {AUTHOR_HANDLE}.
        </p>
      </section>

      <section className="web-account-content" aria-labelledby="web-account-status-title">
        {isCreatorAdmin && (
          <div
            className="web-account-lifetime"
            style={{
              marginBottom: '16px',
              borderColor: '#a7f3d0',
              background: '#f0fdfa',
            }}
          >
            <div className="web-account-lifetime-heading">
              <div className="web-account-lifetime-icon">
                <ShieldCheck aria-hidden="true" size={25} weight="fill" />
              </div>
              <div>
                <span>Recursos exclusivos do criador</span>
                <h3>Painel do Admin</h3>
                <p>
                  Acesse o painel de métricas em tempo real, publique novos avisos manualmente para
                  todos os alunos no aplicativo e gerencie os recursos administrativos.
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '14px' }}>
              <button
                type="button"
                className="web-primary-button"
                onClick={() => {
                  setAdminInitialTab('metrics')
                  navigate('#/admin')
                }}
              >
                <ChartBar aria-hidden="true" size={17} />
                Abrir Painel do Admin (Métricas)
              </button>
              <button
                type="button"
                className="web-secondary-button"
                onClick={() => {
                  setAdminInitialTab('announcements')
                  navigate('#/admin')
                }}
              >
                <Bell aria-hidden="true" size={17} />
                Publicar avisos
              </button>
            </div>
          </div>
        )}

        <div className="web-account-section-heading">
          <span className="web-eyebrow">Licença aberta</span>
          <h2 id="web-account-status-title">Acesso completo liberado</h2>
        </div>

        <div className="web-account-lifetime" role="status">
          <div className="web-account-lifetime-heading">
            <div className="web-account-lifetime-icon">
              <CheckCircle aria-hidden="true" size={25} weight="duotone" />
            </div>
            <div>
              <span>Licença MIT</span>
              <h3>Software 100% gratuito</h3>
              <p>
                Todos os recursos de captura, edição, OCR local, pastas, exportação e sincronização
                permanecem liberados sem planos nem assinaturas.
              </p>
            </div>
          </div>
          <div className="web-account-lifetime-details">
            <div><span>Licença</span><strong>MIT (Open Source)</strong></div>
            <div><span>Cobrança</span><strong>Nenhuma</strong></div>
            <div><span>Autor</span><strong>{AUTHOR_HANDLE}</strong></div>
          </div>
          <div style={{ marginTop: '14px' }}>
            <a className="web-primary-button" href={DOWNLOAD_URL} target="_blank" rel="noreferrer">
              <DownloadSimple aria-hidden="true" size={17} />
              Baixar ResumoSelect para Windows
            </a>
          </div>
        </div>

        <div className="web-account-lifetime" style={{ marginTop: '16px' }}>
          <div className="web-account-lifetime-heading">
            <div className="web-account-lifetime-icon">
              <Bell aria-hidden="true" size={24} weight="duotone" />
            </div>
            <div>
              <span>Avisos e atualizações</span>
              <h3>Novidades e correções recentes</h3>
              <p>Acompanhe as últimas correções do aplicativo e comunicados oficiais.</p>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '14px' }}>
            {publishedAnnouncements.slice(0, 4).map((item) => (
              <article
                key={item.id}
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  border: '1px solid #e4e4e7',
                  background: '#fafafa',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginBottom: '4px' }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#0f766e', textTransform: 'uppercase' }}>
                    {ANNOUNCEMENT_CATEGORY_LABELS[item.category]}
                  </span>
                  {item.version && (
                    <span style={{ fontSize: '11px', fontWeight: 600, color: '#52525b' }}>
                      · v{item.version.replace(/^v/i, '')}
                    </span>
                  )}
                </div>
                <strong style={{ display: 'block', fontSize: '14px', marginBottom: '4px' }}>{item.title}</strong>
                <p style={{ margin: 0, fontSize: '13px', color: '#52525b', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                  {item.body}
                </p>
              </article>
            ))}
          </div>
        </div>

        <div className="web-account-lifetime" style={{ marginTop: '16px' }}>
          <div className="web-account-lifetime-heading">
            <div className="web-account-lifetime-icon">
              <Heart aria-hidden="true" size={24} weight="fill" />
            </div>
            <div>
              <span>Apoio voluntário via Pix</span>
              <h3>{PIX_SUPPORT_HEADING}</h3>
              <p>{PIX_SUPPORT_COPY}</p>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center', marginTop: '14px' }}>
            <img
              src={PIX_QR_SRC}
              alt="QR Code Pix para apoiar o ResumoSelect"
              width={148}
              height={148}
              style={{ borderRadius: '10px', border: '1px solid #d4d4d8', background: '#fff', padding: '6px' }}
            />
            <div style={{ flex: '1 1 220px' }}>
              <p style={{ margin: '0 0 8px', fontSize: '0.82rem', color: '#52525b' }}>
                Chave Pix (aleatória): <code>{PIX_KEY}</code>
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <button
                  className="web-primary-button"
                  onClick={() => { void handleCopyPix(PIX_KEY, 'key') }}
                  type="button"
                >
                  {copiedPix === 'key' ? <Check aria-hidden="true" size={16} /> : <Copy aria-hidden="true" size={16} />}
                  {copiedPix === 'key' ? 'Chave copiada!' : 'Copiar chave Pix'}
                </button>
                <button
                  className="web-secondary-button"
                  onClick={() => { void handleCopyPix(PIX_COPY_PASTE, 'brcode') }}
                  type="button"
                >
                  {copiedPix === 'brcode' ? <Check aria-hidden="true" size={16} /> : <Copy aria-hidden="true" size={16} />}
                  {copiedPix === 'brcode' ? 'Código copiado!' : 'Pix Copia e Cola'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {message && <p className="web-inline-message" role="status">{message}</p>}
        {error && <p className="web-form-error" role="alert">{error}</p>}
      </section>

      <section className="web-account-footer">
        <span><LockKey aria-hidden="true" size={16} />Conta protegida pelo Supabase Auth</span>
        <button onClick={() => { void handleSignOut() }} type="button">
          <SignOut aria-hidden="true" size={16} />
          Sair da conta
        </button>
      </section>
    </main>
  )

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
