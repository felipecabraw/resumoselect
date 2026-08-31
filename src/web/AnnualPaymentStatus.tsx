import { CalendarCheck, CheckCircle, CreditCard } from '@phosphor-icons/react'

import type { OneTimePaymentSummary } from '../lib/subscriptions'

type Props = {
  payment: OneTimePaymentSummary
  onChooseMonthly: () => void
}

function dateLabel(value: string | null): string {
  if (!value) return 'data confirmada pelo servidor'
  return new Date(value).toLocaleDateString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
  })
}

function moneyLabel(amountCents: number): string {
  return (amountCents / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

export function AnnualPaymentStatus({ payment, onChooseMonthly }: Props) {
  return (
    <article className="web-annual-payment-card" aria-labelledby="web-annual-payment-title">
      <div className="web-annual-payment-heading">
        <span className="web-annual-payment-icon" aria-hidden="true"><CheckCircle size={22} weight="duotone" /></span>
        <div>
          <span className="web-eyebrow">ResumoSelect Pro</span>
          <h3 id="web-annual-payment-title">Plano anual confirmado</h3>
          <p>Pagamento único aprovado. Seu acesso permanece ativo até {dateLabel(payment.accessUntil)}.</p>
        </div>
      </div>
      <div className="web-annual-payment-details" aria-label="Detalhes do plano anual">
        <div><CreditCard aria-hidden="true" size={18} weight="duotone" /><span>Valor pago</span><strong>{moneyLabel(payment.amountCents)}</strong></div>
        <div><CalendarCheck aria-hidden="true" size={18} weight="duotone" /><span>Acesso garantido até</span><strong>{dateLabel(payment.accessUntil)}</strong></div>
        <div><CheckCircle aria-hidden="true" size={18} weight="duotone" /><span>Renovação</span><strong>Não automática</strong></div>
      </div>
      <button className="web-secondary-button web-annual-payment-action" onClick={onChooseMonthly} type="button">
        Conhecer plano mensal
      </button>
    </article>
  )
}

