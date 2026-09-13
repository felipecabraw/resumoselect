import { useState, type FormEvent } from 'react'
import { ArrowRight, LockKey } from '@phosphor-icons/react'
import { GoogleWordmark } from '../components/GoogleWordmark'

import { validatePasswordChange } from '../lib/authRecovery'

export type WebAuthMode = 'signIn' | 'signUp' | 'requestReset' | 'updatePassword' | 'confirmEmail'

type Props = {
  mode: WebAuthMode
  busy: boolean
  googleBusy: boolean
  error: string | null
  initialEmail?: string
  onModeChange: (mode: WebAuthMode) => void
  onSubmit: (values: { fullName: string; email: string; password: string }) => Promise<void>
  onGoogle: () => Promise<void>
  onResetPassword: (email: string) => Promise<void>
  onUpdatePassword: (password: string, confirmation: string) => Promise<void>
  onConfirmEmail: (email: string, token: string) => Promise<void>
  onResendConfirmation: (email: string) => Promise<void>
}

export function WebAuthCard({
  mode,
  busy,
  googleBusy,
  error,
  initialEmail = '',
  onModeChange,
  onSubmit,
  onGoogle,
  onResetPassword,
  onUpdatePassword,
  onConfirmEmail,
  onResendConfirmation,
}: Props) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState(initialEmail)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [confirmationCode, setConfirmationCode] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (mode === 'signUp') {
      const validation = validatePasswordChange(password, confirmation)
      if (validation) {
        setLocalError(validation.message)
        return
      }
    }
    setLocalError(null)
    void onSubmit({ fullName, email, password })
  }

  const submitPasswordUpdate = (event: FormEvent) => {
    event.preventDefault()
    const validation = validatePasswordChange(password, confirmation)
    if (validation) {
      setLocalError(validation.message)
      return
    }
    setLocalError(null)
    void onUpdatePassword(password, confirmation)
  }

  const changeMode = (nextMode: WebAuthMode) => {
    setLocalError(null)
    if (nextMode !== 'confirmEmail') setConfirmationCode('')
    onModeChange(nextMode)
  }

  return (
    <section className="web-auth-card" aria-labelledby="web-auth-title">
      <div className="web-auth-kicker"><LockKey aria-hidden="true" size={15} weight="duotone" />Conta ResumoSelect</div>
      <h1 id="web-auth-title">{mode === 'signIn'
          ? 'Entre para continuar'
        : mode === 'signUp'
          ? 'Crie seu acesso gratuito'
        : mode === 'requestReset'
            ? 'Recupere o acesso à sua conta'
            : mode === 'confirmEmail'
              ? 'Confirme seu e-mail'
              : 'Escolha uma nova senha'}</h1>
      <p>{mode === 'signIn'
        ? 'Acesse sua assinatura, pagamentos e o mesmo perfil usado no aplicativo.'
        : mode === 'signUp'
          ? 'Comece com 7 dias gratuitos. Você escolhe o plano depois, sem cartão agora.'
        : mode === 'requestReset'
            ? 'Informe seu e-mail e enviaremos instruções, se houver uma conta correspondente.'
            : mode === 'confirmEmail'
              ? 'Digite o código de 6 dígitos enviado para liberar o acesso à sua conta.'
              : 'Defina uma senha nova para voltar a usar sua conta.'}</p>

      {(mode === 'signIn' || mode === 'signUp') && <div className="web-auth-tabs" role="tablist" aria-label="Acesso">
        <button
          aria-selected={mode === 'signIn'}
          className={mode === 'signIn' ? 'is-active' : ''}
          onClick={() => changeMode('signIn')}
          role="tab"
          type="button"
        >Entrar</button>
        <button
          aria-selected={mode === 'signUp'}
          className={mode === 'signUp' ? 'is-active' : ''}
          onClick={() => changeMode('signUp')}
          role="tab"
          type="button"
        >Criar conta</button>
      </div>}

      {mode === 'requestReset' ? (
        <form className="web-auth-form" onSubmit={(event) => { event.preventDefault(); void onResetPassword(email) }}>
          <label>
            <span>E-mail</span>
            <input autoComplete="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
          </label>
          <button className="web-primary-button" disabled={busy} type="submit">
            {busy ? 'Enviando…' : 'Enviar instruções'}
            <ArrowRight aria-hidden="true" size={17} weight="bold" />
          </button>
          <button className="web-secondary-button" disabled={busy} onClick={() => changeMode('signIn')} type="button">Voltar para entrar</button>
        </form>
      ) : mode === 'confirmEmail' ? (
        <form className="web-auth-form" onSubmit={(event) => {
          event.preventDefault()
          void onConfirmEmail(email, confirmationCode)
        }}>
          <label>
            <span>E-mail</span>
            <input autoComplete="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
          </label>
          <label>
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
          <button className="web-primary-button" disabled={busy || confirmationCode.length !== 6} type="submit">
            {busy ? 'Verificando…' : 'Confirmar e entrar'}
            <ArrowRight aria-hidden="true" size={17} weight="bold" />
          </button>
          <button className="web-secondary-button" disabled={busy} onClick={() => { void onResendConfirmation(email) }} type="button">Reenviar código</button>
          <button className="web-secondary-button" disabled={busy} onClick={() => changeMode('signIn')} type="button">Usar outro e-mail</button>
        </form>
      ) : mode === 'updatePassword' ? (
        <form className="web-auth-form" onSubmit={submitPasswordUpdate}>
          <label>
            <span>Nova senha</span>
            <input autoComplete="new-password" minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
          </label>
          <label>
            <span>Confirme a nova senha</span>
            <input autoComplete="new-password" minLength={8} onChange={(event) => setConfirmation(event.target.value)} required type="password" value={confirmation} />
          </label>
          <button className="web-primary-button" disabled={busy} type="submit">
            {busy ? 'Salvando…' : 'Salvar nova senha'}
            <ArrowRight aria-hidden="true" size={17} weight="bold" />
          </button>
        </form>
      ) : <form className="web-auth-form" onSubmit={submit}>
        {mode === 'signUp' && (
          <label>
            <span>Nome completo</span>
            <input autoComplete="name" minLength={2} onChange={(event) => setFullName(event.target.value)} required value={fullName} />
          </label>
        )}
        <label>
          <span>E-mail</span>
          <input autoComplete="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
        </label>
        <label>
          <span>Senha</span>
          <input autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'} minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
        </label>
        {mode === 'signUp' && (
          <label>
            <span>Confirmar senha</span>
            <input autoComplete="new-password" minLength={8} onChange={(event) => { setConfirmation(event.target.value); setLocalError(null) }} required type="password" value={confirmation} />
          </label>
        )}
        <button className="web-primary-button" disabled={busy || googleBusy || (mode === 'signUp' && (password.length < 8 || password !== confirmation))} type="submit">
          {busy ? 'Aguarde…' : mode === 'signIn' ? 'Entrar na conta' : 'Criar conta gratuita'}
          <ArrowRight aria-hidden="true" size={17} weight="bold" />
        </button>
      </form>}

      {(mode === 'signIn' || mode === 'signUp') && <>
        {mode === 'signIn' && <button className="web-auth-recovery-link" disabled={busy || googleBusy} onClick={() => changeMode('requestReset')} type="button">Esqueci minha senha</button>}
        <div className="web-auth-divider"><span>ou</span></div>
        <button className="web-google-button" data-auth-provider="google" disabled={busy || googleBusy} onClick={() => { void onGoogle() }} type="button">
          {googleBusy ? 'Abrindo Google…' : <><span>Continuar com</span> <GoogleWordmark /></>}
        </button>
      </>}

      {(localError || error) && <p className="web-form-error" role="alert">{localError || error}</p>}
      <small className="web-auth-privacy">O ResumoSelect não solicita CPF no cadastro. Dados fiscais, quando necessários, ficam restritos ao checkout seguro.</small>
    </section>
  )
}
