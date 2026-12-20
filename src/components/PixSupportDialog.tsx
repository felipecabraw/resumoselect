import { BookOpen, Check, Copy, Heart, ShieldCheck, Sparkle } from '@phosphor-icons/react'
import { useState } from 'react'

import {
  AUTHOR_HANDLE,
  PIX_COPY_PASTE,
  PIX_KEY,
  PIX_QR_SRC,
  PIX_SUPPORT_COPY,
  PIX_SUPPORT_HEADING,
} from '../lib/pixSupport'
import { trackDesktopEvent } from '../lib/telemetry'
import { Modal } from './Modal'

type Props = {
  open: boolean
  onClose: () => void
}

export function PixSupportDialog({ open, onClose }: Props) {
  const [copiedKind, setCopiedKind] = useState<'key' | 'brcode' | null>(null)

  if (!open) return null

  const copyValue = async (value: string, kind: 'key' | 'brcode') => {
    try {
      await navigator.clipboard?.writeText(value)
      setCopiedKind(kind)
      void trackDesktopEvent(kind === 'key' ? 'pix_key_copy' : 'pix_brcode_copy')
      window.setTimeout(() => setCopiedKind((current) => (current === kind ? null : current)), 2500)
    } catch {
      setCopiedKind(null)
    }
  }

  return (
    <Modal
      title="Apoiar o ResumoSelect"
      subtitle="Projeto independente · 100% gratuito sob Licença MIT"
      className="pix-support-modal"
      busy={false}
      onClose={onClose}
    >
      <div className="pix-support-panel">
        <div className="pix-support-hero">
          <div className="pix-support-badge">
            <Heart aria-hidden="true" size={14} weight="fill" />
            <span>Gratuito para sempre · Sem anúncios</span>
          </div>
          <h3>{PIX_SUPPORT_HEADING}</h3>
          <p>{PIX_SUPPORT_COPY}</p>

          <div className="pix-impact-row" aria-label="Benefícios mantidos pela comunidade">
            <span><BookOpen aria-hidden="true" size={14} weight="duotone" />Feito para estudantes</span>
            <span><ShieldCheck aria-hidden="true" size={14} weight="duotone" />Sem planos ou travas</span>
            <span><Sparkle aria-hidden="true" size={14} weight="duotone" />Atualizações contínuas</span>
          </div>
        </div>

        <div className="pix-support-card">
          <div className="pix-qr-column">
            <div className="pix-qr-frame">
              <img
                src={PIX_QR_SRC}
                alt="QR Code Pix para contribuir com o desenvolvimento do ResumoSelect"
                width={176}
                height={176}
              />
            </div>
            <small>Aponte a câmera do app do seu banco</small>
          </div>

          <div className="pix-support-details">
            <div className="pix-key-block">
              <span>Chave Pix (aleatória)</span>
              <code>{PIX_KEY}</code>
            </div>

            <div className="pix-support-actions">
              <button
                type="button"
                className="confirm-button"
                onClick={() => void copyValue(PIX_KEY, 'key')}
              >
                {copiedKind === 'key' ? <Check aria-hidden="true" size={15} weight="bold" /> : <Copy aria-hidden="true" size={15} />}
                {copiedKind === 'key' ? 'Chave copiada!' : 'Copiar chave Pix'}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => void copyValue(PIX_COPY_PASTE, 'brcode')}
              >
                {copiedKind === 'brcode' ? <Check aria-hidden="true" size={15} weight="bold" /> : <Copy aria-hidden="true" size={15} />}
                {copiedKind === 'brcode' ? 'Código copiado!' : 'Pix Copia e Cola'}
              </button>
            </div>

            {copiedKind && (
              <p className="pix-copy-feedback" role="status" aria-live="polite">
                {copiedKind === 'key'
                  ? 'Chave Pix copiada para a área de transferência.'
                  : 'Código Pix Copia e Cola copiado. Basta colar no aplicativo do seu banco.'}
              </p>
            )}

            <small className="pix-support-note">
              Qualquer valor faz diferença para manter o projeto e a nuvem no ar · Mantido por{' '}
              <strong>{AUTHOR_HANDLE}</strong>
            </small>
          </div>
        </div>
      </div>
    </Modal>
  )
}
