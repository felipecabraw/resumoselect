import { useCallback, useEffect, useMemo, useState } from 'react'
import { CardPayment, initMercadoPago } from '../lib/mercadoPagoSdk'
import { ArrowLeft, CreditCard, LockKey, ShieldCheck } from '@phosphor-icons/react'
import './MonthlyCardCheckout.css'

type Props = {
  publicKey: string
  environment: 'test' | 'production'
  payerEmail: string | null
  authorizing: boolean
  onAuthorize: (cardTokenId: string) => Promise<void>
  onCancel: () => void
}

export function MonthlyCardCheckout({
  publicKey,
  environment,
  payerEmail,
  authorizing,
  onAuthorize,
  onCancel,
}: Props) {
  const [ready, setReady] = useState(false)
  const [safeError, setSafeError] = useState<string | null>(null)

  initMercadoPago(publicKey, { locale: 'pt-BR' })

  const initialization = useMemo(() => (
    payerEmail ? { amount: 19.9, payer: { email: payerEmail } } : { amount: 19.9 }
  ), [payerEmail])
  const customization = useMemo(() => ({
    paymentMethods: {
      minInstallments: 1,
      maxInstallments: 1,
      types: { included: ['credit_card'] as Array<'credit_card'> },
    },
    visual: {
      style: {
        theme: 'flat',
        customVariables: {
          baseColor: '#0f766e',
          borderRadiusMedium: '12px',
          formBackgroundColor: '#ffffff',
          inputBackgroundColor: '#ffffff',
        },
      },
      texts: {
        formSubmit: 'Confirmar assinatura',
        formTitle: 'Dados do cartão',
      },
    },
  }), [])

  useEffect(() => {
    if (ready) return
    const timeout = window.setTimeout(() => {
      setReady(true)
      setSafeError('Os campos seguros demoraram mais que o esperado. Volte aos planos e tente novamente.')
    }, 15_000)
    return () => window.clearTimeout(timeout)
  }, [ready])

  const handleReady = useCallback(() => {
    setReady(true)
    setSafeError(null)
  }, [])

  const handleError = useCallback((error: { cause?: string }) => {
    setReady(true)
    const code = error.cause && /^[a-z0-9_.-]{1,100}$/iu.test(error.cause) ? ` Código: ${error.cause}.` : ''
    setSafeError(`Não foi possível carregar os campos seguros do cartão. Tente novamente.${code}`)
  }, [])

  const handleSubmit = useCallback(async (formData: { token: string }) => {
    const token = typeof formData.token === 'string' ? formData.token.trim() : ''
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(token)) {
      setSafeError('Preencha novamente os dados seguros do cartão.')
      return
    }
    setSafeError(null)
    try {
      await onAuthorize(token)
    } catch {
      setSafeError('Não foi possível autorizar a assinatura agora. Tente novamente em alguns instantes.')
    }
  }, [onAuthorize])

  return (
    <section className="monthly-card-checkout" aria-labelledby="monthly-checkout-title">
      <header className="monthly-card-checkout-header">
        <button
          className="monthly-card-back"
          disabled={authorizing}
          onClick={onCancel}
          type="button"
        >
          <ArrowLeft aria-hidden="true" size={16} weight="bold" />
          Voltar aos planos
        </button>
        {environment === 'test' && <span className="payment-test-badge">Ambiente de teste</span>}
      </header>

      <div className="monthly-card-summary">
        <span className="monthly-card-summary-icon" aria-hidden="true">
          <CreditCard size={22} weight="duotone" />
        </span>
        <div>
          <span>ResumoSelect Pro mensal</span>
          <strong id="monthly-checkout-title">R$ 19,90 <small>por mês</small></strong>
          <p>Renovação automática no cartão. Cancele quando quiser.</p>
        </div>
        <span className="monthly-card-secure"><ShieldCheck aria-hidden="true" size={16} weight="duotone" /> Protegido pelo Mercado Pago</span>
      </div>

      <div className={`monthly-card-fields${ready ? ' is-ready' : ''}${authorizing ? ' is-authorizing' : ''}`}>
        {!ready && (
          <div className="payment-fields-skeleton" aria-live="polite">
            <span>Carregando campos seguros</span>
            <i /><i /><i />
          </div>
        )}
        <CardPayment
          customization={customization}
          id="resumoselectMonthlyCard"
          initialization={initialization}
          locale="pt-BR"
          onError={handleError}
          onReady={handleReady}
          onSubmit={handleSubmit}
        />
        {authorizing && (
          <div className="payment-authorizing-overlay" aria-live="assertive">
            <LockKey aria-hidden="true" size={20} weight="duotone" />
            <strong>Autorizando sua assinatura</strong>
            <span>Não feche esta tela enquanto o Mercado Pago valida o cartão.</span>
          </div>
        )}
      </div>

      {safeError && <p className="monthly-card-error" role="alert">{safeError}</p>}
      {environment === 'test' && (
        <p className="monthly-card-test-help" role="note">
          Para aprovar o teste, use um cartão de teste com titular APRO e CPF 12345678909. Não use dados pessoais.
        </p>
      )}
      <p className="monthly-card-privacy">
        Os dados do cartão são enviados diretamente ao Mercado Pago e não ficam armazenados no ResumeSelect.
      </p>
    </section>
  )
}
