import { useCallback, useEffect, useMemo, useState, type ComponentProps } from 'react'
import { ArrowLeft, CalendarCheck, CheckCircle, CreditCard, LockKey, ShieldCheck } from '@phosphor-icons/react'

import { MonthlyCardCheckout } from '../components/MonthlyCardCheckout'
import { Payment, initMercadoPago } from '../lib/mercadoPagoSdk'
import {
  PaymentService,
  type AnnualCheckoutIntent,
  type AnnualPaymentInput,
  type MonthlyCheckoutIntent,
  type PaymentPlan,
} from '../lib/payments'

type Props = {
  plan: PaymentPlan
  email: string
  orderId?: string
  paymentService: PaymentService
  onBack: () => void
  onComplete: (orderId: string) => Promise<void>
}

type BrickFormData = {
  token?: unknown
  payment_method_id?: unknown
  issuer_id?: unknown
  installments?: unknown
  payer?: { identification?: { type?: unknown; number?: unknown } }
}

type PaymentSubmit = NonNullable<ComponentProps<typeof Payment>['onSubmit']>

export function WebCheckout({ plan, email, orderId, paymentService, onBack, onComplete }: Props) {
  const [monthlyIntent, setMonthlyIntent] = useState<MonthlyCheckoutIntent | null>(null)
  const [annualIntent, setAnnualIntent] = useState<AnnualCheckoutIntent | null>(null)
  const [busy, setBusy] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      await Promise.resolve()
      if (cancelled) return
      setBusy(true)
      setError(null)
      setMessage(null)
      setMonthlyIntent(null)
      setAnnualIntent(null)
      setSubmitting(false)
      try {
        if (plan === 'monthly') setMonthlyIntent(await paymentService.prepareMonthly(orderId))
        else setAnnualIntent(await paymentService.prepareAnnual(orderId))
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'Não foi possível preparar o checkout.')
      } finally {
        if (!cancelled) setBusy(false)
      }
    })()
    return () => { cancelled = true }
  }, [orderId, paymentService, plan])

  const handleMonthlyAuthorize = useCallback(async (token: string) => {
    if (!monthlyIntent || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const result = await paymentService.authorizeMonthly(monthlyIntent.orderId, token)
      setMessage('Cartão autorizado. A primeira cobrança será confirmada pelo Mercado Pago.')
      await onComplete(result.orderId)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível autorizar a assinatura.')
      throw reason
    } finally {
      setSubmitting(false)
    }
  }, [monthlyIntent, onComplete, paymentService, submitting])

  const handleAnnualSubmit: PaymentSubmit = useCallback(async (payload) => {
    if (!annualIntent || submitting) return
    const form = payload.formData as unknown as BrickFormData
    const token = typeof form.token === 'string' ? form.token.trim() : ''
    const paymentMethodId = typeof form.payment_method_id === 'string' ? form.payment_method_id.trim() : ''
    const issuerId = typeof form.issuer_id === 'string' ? form.issuer_id.trim() : null
    const installments = typeof form.installments === 'number' ? form.installments : Number.NaN
    const identificationType = form.payer?.identification?.type
    const identificationNumber = typeof form.payer?.identification?.number === 'string'
      ? form.payer.identification.number.replace(/\D/gu, '')
      : ''
    if (
      (identificationType !== 'CPF' && identificationType !== 'CNPJ')
      || !token
      || !paymentMethodId
      || !Number.isInteger(installments)
    ) {
      setError('Preencha os dados do cartão e a identificação do pagador.')
      return
    }
    const input: AnnualPaymentInput = {
      token,
      paymentMethodId,
      issuerId,
      installments,
      identificationType,
      identificationNumber,
    }
    setSubmitting(true)
    setError(null)
    try {
      const result = await paymentService.payAnnual(annualIntent.orderId, input)
      if (result.status === 'approved') {
        setMessage('Pagamento aprovado. Seu plano anual está ativo.')
      } else {
        setMessage('Pagamento enviado. O status será atualizado assim que o Mercado Pago confirmar.')
      }
      await onComplete(result.orderId)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível processar o pagamento.')
    } finally {
      setSubmitting(false)
    }
  }, [annualIntent, onComplete, paymentService, submitting])

  const annualInitialization = useMemo(() => ({
    amount: 159.9,
    payer: {
      email: annualIntent?.payerEmail ?? email,
      entityType: 'individual' as const,
    },
  }), [annualIntent?.payerEmail, email])
  const annualCustomization = useMemo(() => ({
    paymentMethods: {
      creditCard: 'all' as const,
      minInstallments: 1,
      maxInstallments: 12,
    },
    visual: {
      style: {
        theme: 'flat' as const,
        customVariables: {
          baseColor: '#117f73',
          borderRadiusMedium: '12px',
          formBackgroundColor: '#ffffff',
          inputBackgroundColor: '#ffffff',
        },
      },
    },
  }), [])

  if (annualIntent) initMercadoPago(annualIntent.publicKey, { locale: 'pt-BR' })

  return (
    <main className="web-page web-checkout-page">
      <header className="web-checkout-topbar">
        <button className="web-back-link" disabled={busy || submitting} onClick={onBack} type="button">
          <ArrowLeft aria-hidden="true" size={17} weight="bold" /> Voltar
        </button>
        <span className="web-secure-label"><ShieldCheck aria-hidden="true" size={16} weight="duotone" /> Checkout seguro</span>
      </header>

      <div className="web-checkout-layout">
        <section className="web-checkout-copy">
          <span className="web-eyebrow">ResumoSelect Pro</span>
          <h1>{plan === 'monthly' ? 'Seu estudo continua em movimento.' : 'Um ano inteiro para organizar sua revisão.'}</h1>
          <p>{plan === 'monthly'
            ? 'Assine mensalmente e mantenha acesso contínuo ao aplicativo.'
            : 'Pagamento único, acesso por 365 dias e sem renovação automática.'}</p>
          <div className="web-checkout-assurance"><LockKey aria-hidden="true" size={18} weight="duotone" /><span>Os dados do cartão são enviados diretamente ao Mercado Pago.</span></div>
          <div className="web-checkout-benefit"><CalendarCheck aria-hidden="true" size={19} weight="duotone" /><span>{plan === 'monthly' ? 'Renovação mensal até você pausar ou cancelar.' : 'Acesso garantido por 365 dias após a aprovação.'}</span></div>
        </section>

        <section className="web-checkout-panel" aria-busy={busy || submitting}>
          <div className="web-checkout-plan-header">
            <span className="web-checkout-plan-icon" aria-hidden="true"><CreditCard size={21} weight="duotone" /></span>
            <div><span>{plan === 'monthly' ? 'Plano mensal' : 'Plano anual'}</span><strong>{plan === 'monthly' ? 'R$ 19,90' : 'R$ 159,90'}</strong></div>
            <small>{plan === 'monthly' ? 'por mês' : '12 meses'}</small>
          </div>

          {busy && !monthlyIntent && !annualIntent && <div className="web-checkout-loading" role="status"><span /><span /><span /><strong>Preparando ambiente seguro…</strong></div>}
          {!busy && plan === 'monthly' && monthlyIntent && (
            <MonthlyCardCheckout
              authorizing={submitting}
              environment={monthlyIntent.environment}
              onAuthorize={handleMonthlyAuthorize}
              onCancel={onBack}
              payerEmail={monthlyIntent.payerEmail}
              publicKey={monthlyIntent.publicKey}
            />
          )}
          {!busy && plan === 'annual' && annualIntent && (
            <div className={`web-payment-brick-shell${submitting ? ' is-submitting' : ''}`}>
              <Payment
                customization={annualCustomization}
                id="resumoselectAnnualPayment"
                initialization={annualInitialization}
                locale="pt-BR"
                onError={() => setError('Não foi possível carregar os meios de pagamento. Tente novamente.')}
                onSubmit={handleAnnualSubmit}
              />
              {submitting && <div className="web-payment-brick-overlay" role="status"><LockKey aria-hidden="true" size={19} weight="duotone" /><strong>Processando pagamento…</strong><span>Não feche esta página enquanto o Mercado Pago confirma a cobrança.</span></div>}
              {annualIntent.environment === 'test' && <p className="web-test-help">Ambiente de teste: use os dados de teste do Mercado Pago. Não informe dados pessoais.</p>}
            </div>
          )}
          {message && <div className="web-checkout-success" role="status"><CheckCircle aria-hidden="true" size={21} weight="duotone" />{message}</div>}
          {error && <p className="web-form-error" role="alert">{error}</p>}
        </section>
      </div>
    </main>
  )
}
