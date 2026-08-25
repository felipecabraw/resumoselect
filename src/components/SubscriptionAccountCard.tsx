import { useState } from 'react'
import {
  CalendarBlank,
  CheckCircle,
  ClockCountdown,
  Receipt,
  WarningCircle,
} from '@phosphor-icons/react'

import type { SubscriptionSummary } from '../lib/subscriptions'

type Props = {
  subscription: SubscriptionSummary
  busy: boolean
  onCancel: () => Promise<void>
}

function displayDate(value: string | null): string | null {
  if (!value) return null
  return new Date(value).toLocaleDateString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
  })
}

function displayMoney(amountCents: number): string {
  return (amountCents / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

export function SubscriptionAccountCard({ subscription, busy, onCancel }: Props) {
  const [confirmingCancellation, setConfirmingCancellation] = useState(false)
  const [acknowledged, setAcknowledged] = useState(false)
  const nextPayment = displayDate(subscription.nextPaymentAt)
  const accessUntil = displayDate(subscription.accessUntil)
  const active = subscription.lifecycle === 'active'
  const cancellationScheduled = subscription.lifecycle === 'cancellation_scheduled'
  const awaitingCharge = subscription.lifecycle === 'awaiting_first_charge'
  const pastDue = subscription.lifecycle === 'past_due'

  const title = active
    ? 'Assinatura confirmada'
    : cancellationScheduled
      ? 'Renovação cancelada'
      : awaitingCharge
        ? 'Assinatura autorizada'
        : pastDue
          ? 'Pagamento em regularização'
          : 'Assinatura encerrada'
  const copy = active
    ? 'Seu plano mensal está ativo e as próximas cobranças serão feitas pelo Mercado Pago.'
    : cancellationScheduled
      ? 'Não haverá nova cobrança. Seu período já pago continua disponível normalmente.'
      : awaitingCharge
        ? 'O cartão foi autorizado. O acesso será atualizado quando a primeira cobrança for aprovada.'
        : pastDue
          ? 'O Mercado Pago está tentando regularizar a renovação do seu plano.'
          : 'Este ciclo terminou e não existem novas cobranças programadas.'

  return (
    <article className={`subscription-account-card is-${subscription.lifecycle}`}>
      <div className="subscription-account-header">
        <span className="subscription-account-icon" aria-hidden="true">
          {active || cancellationScheduled
            ? <CheckCircle size={24} weight="duotone" />
            : awaitingCharge
              ? <ClockCountdown size={24} weight="duotone" />
              : <WarningCircle size={24} weight="duotone" />}
        </span>
        <div>
          <span>ResumoSelect Pro</span>
          <strong>{title}</strong>
          <p>{copy}</p>
        </div>
      </div>

      <div className="subscription-account-details">
        <div>
          <Receipt aria-hidden="true" size={18} weight="duotone" />
          <span>Plano mensal</span>
          <strong>{displayMoney(subscription.amountCents)} por mês</strong>
        </div>
        {nextPayment && (
          <div>
            <CalendarBlank aria-hidden="true" size={18} weight="duotone" />
            <span>Próxima cobrança</span>
            <strong>{nextPayment}</strong>
          </div>
        )}
        {accessUntil && (
          <div>
            <CheckCircle aria-hidden="true" size={18} weight="duotone" />
            <span>Acesso garantido até</span>
            <strong>{accessUntil}</strong>
          </div>
        )}
      </div>

      {active && subscription.canCancel && !confirmingCancellation && (
        <button
          className="subscription-cancel-start"
          disabled={busy}
          onClick={() => setConfirmingCancellation(true)}
          type="button"
        >
          Cancelar renovação
        </button>
      )}

      {active && subscription.canCancel && confirmingCancellation && (
        <div className="subscription-cancel-confirmation">
          <strong>Confirmar o cancelamento da renovação?</strong>
          <p>
            Você continuará com acesso até {accessUntil ?? 'o fim do período pago'}.
            Depois dessa data, não haverá nova cobrança automática.
          </p>
          <label>
            <input
              checked={acknowledged}
              name="subscription-cancellation-acknowledgement"
              onChange={(event) => setAcknowledged(event.target.checked)}
              type="checkbox"
            />
            <span>Entendi que o cancelamento não reembolsa nem reduz o período já pago.</span>
          </label>
          <div>
            <button
              className="secondary-button"
              disabled={busy}
              onClick={() => {
                setAcknowledged(false)
                setConfirmingCancellation(false)
              }}
              type="button"
            >
              Manter assinatura
            </button>
            <button
              className="subscription-cancel-final"
              disabled={busy || !acknowledged}
              onClick={() => { void onCancel() }}
              type="button"
            >
              {busy ? 'Cancelando renovação…' : 'Confirmar cancelamento'}
            </button>
          </div>
        </div>
      )}
    </article>
  )
}
