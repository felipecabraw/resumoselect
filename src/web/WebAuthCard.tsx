import { useState, type FormEvent } from 'react'
import { ArrowRight, GoogleLogo, LockKey } from '@phosphor-icons/react'

type Props = {
  mode: 'signIn' | 'signUp'
  busy: boolean
  googleBusy: boolean
  error: string | null
  initialEmail?: string
  onModeChange: (mode: 'signIn' | 'signUp') => void
  onSubmit: (values: { fullName: string; email: string; password: string }) => Promise<void>
  onGoogle: () => Promise<void>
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
}: Props) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState(initialEmail)
  const [password, setPassword] = useState('')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void onSubmit({ fullName, email, password })
  }

  return (
    <section className="web-auth-card" aria-labelledby="web-auth-title">
      <div className="web-auth-kicker"><LockKey aria-hidden="true" size={15} weight="duotone" />Conta ResumoSelect</div>
      <h1 id="web-auth-title">{mode === 'signIn' ? 'Entre para continuar' : 'Crie seu acesso gratuito'}</h1>
      <p>{mode === 'signIn'
        ? 'Acesse sua assinatura, pagamentos e o mesmo perfil usado no aplicativo.'
        : 'Comece com 7 dias gratuitos. Você escolhe o plano depois, sem cartão agora.'}</p>

      <div className="web-auth-tabs" role="tablist" aria-label="Acesso">
        <button
          aria-selected={mode === 'signIn'}
          className={mode === 'signIn' ? 'is-active' : ''}
          onClick={() => onModeChange('signIn')}
          role="tab"
          type="button"
        >Entrar</button>
        <button
          aria-selected={mode === 'signUp'}
          className={mode === 'signUp' ? 'is-active' : ''}
          onClick={() => onModeChange('signUp')}
          role="tab"
          type="button"
        >Criar conta</button>
      </div>

      <form className="web-auth-form" onSubmit={submit}>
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
        <button className="web-primary-button" disabled={busy || googleBusy} type="submit">
          {busy ? 'Aguarde…' : mode === 'signIn' ? 'Entrar na conta' : 'Criar conta gratuita'}
          <ArrowRight aria-hidden="true" size={17} weight="bold" />
        </button>
      </form>

      <div className="web-auth-divider"><span>ou</span></div>
      <button className="web-google-button" data-auth-provider="google" disabled={busy || googleBusy} onClick={() => { void onGoogle() }} type="button">
        <GoogleLogo aria-hidden="true" size={18} weight="bold" />
        {googleBusy ? 'Abrindo Google…' : 'Continuar com Google'}
      </button>

      {error && <p className="web-form-error" role="alert">{error}</p>}
      <small className="web-auth-privacy">O ResumoSelect não solicita CPF no cadastro. Dados fiscais, quando necessários, ficam restritos ao checkout seguro.</small>
    </section>
  )
}
