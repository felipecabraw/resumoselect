import { useState, type FormEvent } from 'react'
import { SignOut, X } from '@phosphor-icons/react'

import { validatePasswordChange } from '../lib/authRecovery'
import type { CommercialAccessSnapshot } from '../lib/commercialAccess'

type AuthMode = 'signIn' | 'signUp'

function GoogleMark() {
  return (
    <span className="google-brand-wordmark" aria-hidden="true">
      <span>G</span>
      <span>o</span>
      <span>o</span>
      <span>g</span>
      <span>l</span>
      <span>e</span>
    </span>
  )
}

type Props = {
  access: CommercialAccessSnapshot
  open: boolean
  busy: boolean
  googleBusy?: boolean
  message: string | null
  confirmationEmail: string | null
  passwordRecovery?: boolean
  onClose: () => void
  onSignIn: (email: string, password: string) => Promise<void>
  onGoogleSignIn?: () => Promise<void>
  onSignUp: (fullName: string, email: string, password: string) => Promise<void>
  onVerifyEmail: (email: string, token: string) => Promise<void>
  onResendConfirmation: (email: string) => Promise<void>
  onRequestPasswordReset?: (email: string) => Promise<void>
  onUpdatePassword?: (password: string, confirmation: string) => Promise<void>
  onCancelConfirmation: () => void
  onSignOut: () => Promise<void>
}

export function CommercialAccess({
  access,
  open,
  busy,
  googleBusy = false,
  message,
  confirmationEmail,
  passwordRecovery = false,
  onClose,
  onSignIn,
  onGoogleSignIn,
  onSignUp,
  onVerifyEmail,
  onResendConfirmation,
  onRequestPasswordReset,
  onUpdatePassword,
  onCancelConfirmation,
  onSignOut,
}: Props) {
  const [mode, setMode] = useState<AuthMode>('signIn')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [code, setCode] = useState('')
  const [resetMode, setResetMode] = useState(false)
  const [resetEmail, setResetEmail] = useState('')
  const [recoveryPassword, setRecoveryPassword] = useState('')
  const [recoveryConfirmation, setRecoveryConfirmation] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  if (!open) return null

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (mode === 'signIn') {
      setFormError(null)
      await onSignIn(email, password)
      return
    }
    const validation = validatePasswordChange(password, passwordConfirmation)
    if (validation) {
      setFormError(validation.message)
      return
    }
    setFormError(null)
    await onSignUp(fullName, email, password)
  }

  return (
    <div className="dialog-layer" onMouseDown={onClose}>
      <div
        className="app-dialog access-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="access-dialog-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="dialog-header">
          <div className="info-dialog-brand">
            <img className="info-dialog-mark" src="/app-icon.png" alt="" />
            <div>
              <span className="dialog-kicker">Sincronização opcional · Gratuito (MIT)</span>
              <h2 id="access-dialog-title">
                {access.userId ? 'Conta conectada' : 'Entrar para sincronizar na nuvem'}
              </h2>
            </div>
          </div>
          <button
            className="dialog-close"
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de conta"
          >
            <X aria-hidden="true" size={16} weight="bold" />
          </button>
        </div>

        <p className="dialog-lead">
          {access.userId
            ? 'Sua conta está conectada para sincronizar pastas e resumos entre computadores. Todos os recursos do aplicativo são 100% gratuitos.'
            : 'O ResumoSelect é 100% gratuito e funciona offline sem conta. Entre apenas se quiser sincronizar seus resumos entre vários computadores.'}
        </p>

        {message && (
          <p className="access-feedback" role="status">
            {message}
          </p>
        )}

        {passwordRecovery && onUpdatePassword ? (
          <form
            className="access-form"
            onSubmit={async (event) => {
              event.preventDefault()
              const validation = validatePasswordChange(recoveryPassword, recoveryConfirmation)
              if (validation) {
                setFormError(validation.message)
                return
              }
              setFormError(null)
              await onUpdatePassword(recoveryPassword, recoveryConfirmation)
            }}
          >
            <label>
              Nova senha
              <input
                autoComplete="new-password"
                minLength={8}
                required
                type="password"
                value={recoveryPassword}
                onChange={(event) => setRecoveryPassword(event.target.value)}
              />
            </label>
            <label>
              Confirmar nova senha
              <input
                autoComplete="new-password"
                minLength={8}
                required
                type="password"
                value={recoveryConfirmation}
                onChange={(event) => setRecoveryConfirmation(event.target.value)}
              />
            </label>
            {formError && <p className="access-feedback" role="alert">{formError}</p>}
            <button className="confirm-button" disabled={busy} type="submit">
              {busy ? 'Salvando…' : 'Salvar nova senha'}
            </button>
          </form>
        ) : confirmationEmail ? (
          <form
            className="access-form"
            onSubmit={async (event) => {
              event.preventDefault()
              await onVerifyEmail(confirmationEmail, code)
            }}
          >
            <p className="access-section-copy">
              Digite o código de 6 dígitos enviado para <strong>{confirmationEmail}</strong>.
            </p>
            <label>
              Código de confirmação
              <input
                inputMode="numeric"
                maxLength={6}
                pattern="[0-9]{6}"
                required
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </label>
            <div className="dialog-actions">
              <button className="secondary-button" disabled={busy} type="button" onClick={onCancelConfirmation}>
                Voltar
              </button>
              <button
                className="secondary-button"
                disabled={busy}
                type="button"
                onClick={() => void onResendConfirmation(confirmationEmail)}
              >
                Reenviar código
              </button>
              <button className="confirm-button" disabled={busy || code.length !== 6} type="submit">
                {busy ? 'Verificando…' : 'Confirmar código'}
              </button>
            </div>
          </form>
        ) : access.userId ? (
          <div className="access-account-panel">
            <p className="access-section-copy">
              Sessão ativa para sincronização na nuvem. Seus resumos permanecem salvos localmente mesmo se você sair.
            </p>
            <div className="dialog-actions">
              <button className="secondary-button" disabled={busy} type="button" onClick={onClose}>
                Fechar
              </button>
              <button className="delete-button" disabled={busy} type="button" onClick={() => void onSignOut()}>
                <SignOut aria-hidden="true" size={15} />
                Sair da conta
              </button>
            </div>
          </div>
        ) : resetMode && onRequestPasswordReset ? (
          <form
            className="access-form"
            onSubmit={async (event) => {
              event.preventDefault()
              await onRequestPasswordReset(resetEmail)
            }}
          >
            <label>
              E-mail da conta
              <input
                autoComplete="email"
                required
                type="email"
                value={resetEmail}
                onChange={(event) => setResetEmail(event.target.value)}
              />
            </label>
            <div className="dialog-actions">
              <button className="secondary-button" type="button" onClick={() => setResetMode(false)}>
                Voltar
              </button>
              <button className="confirm-button" disabled={busy} type="submit">
                {busy ? 'Enviando…' : 'Enviar link de recuperação'}
              </button>
            </div>
          </form>
        ) : (
          <form className="access-form" onSubmit={(event) => void submit(event)}>
            <div className="access-mode-tabs" role="tablist" aria-label="Tipo de acesso">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signIn'}
                className={mode === 'signIn' ? 'is-active' : ''}
                onClick={() => { setMode('signIn'); setFormError(null) }}
              >
                Entrar
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signUp'}
                className={mode === 'signUp' ? 'is-active' : ''}
                onClick={() => { setMode('signUp'); setFormError(null) }}
              >
                Criar conta
              </button>
            </div>

            {mode === 'signUp' && (
              <label>
                Nome completo
                <input
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                />
              </label>
            )}

            <label>
              E-mail
              <input
                autoComplete="email"
                required
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>

            <label>
              Senha
              <input
                autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
                minLength={8}
                required
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>

            {mode === 'signUp' && (
              <label>
                Confirmar senha
                <input
                  autoComplete="new-password"
                  minLength={8}
                  required
                  type="password"
                  value={passwordConfirmation}
                  onChange={(event) => setPasswordConfirmation(event.target.value)}
                />
              </label>
            )}

            {formError && <p className="access-feedback" role="alert">{formError}</p>}

            {mode === 'signIn' && onRequestPasswordReset && (
              <button
                className="access-inline-link"
                type="button"
                onClick={() => { setResetEmail(email); setResetMode(true) }}
              >
                Esqueci minha senha
              </button>
            )}

            <button className="confirm-button" disabled={busy} type="submit">
              {busy ? 'Conectando…' : mode === 'signIn' ? 'Entrar' : 'Criar conta gratuita'}
            </button>

            {onGoogleSignIn && (
              <button
                className="secondary-button google-auth-button"
                disabled={busy || googleBusy}
                type="button"
                onClick={() => void onGoogleSignIn()}
              >
                Continuar com <GoogleMark />
              </button>
            )}
          </form>
        )}

        <p className="access-footnote">
          Software gratuito sob licença MIT · Desenvolvido por @servidor_ia_br. Nenhum dado financeiro é coletado.
        </p>
      </div>
    </div>
  )
}
