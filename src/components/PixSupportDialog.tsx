import { Check, Copy, Heart } from '@phosphor-icons/react'
import { useState } from 'react'

import {
  AUTHOR_HANDLE,
  PIX_COPY_PASTE,
  PIX_KEY,
  PIX_QR_SRC,
  PIX_SUPPORT_COPY,
  PIX_SUPPORT_HEADING,
} from '../lib/pixSupport'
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
      window.setTimeout(() => setCopiedKind((current) => (current === kind ? null : current)), 2500)
    } catch {
      setCopiedKind(null)
    }
  }

  return (
    <Modal title="Apoiar o ResumoSelect" busy={false} onClose={onClose}>
      <div className="pix-support-panel">
        <div className="pix-support-intro">
          <div className="pix-support-badge">
            <Heart aria-hidden="true" size={15} weight="fill" />
            <span>Gratuito · Licença MIT</span>
          </div>
          <h3>{PIX_SUPPORT_HEADING}</h3>
          <p>{PIX_SUPPORT_COPY}</p>
        </div>

        <div className="pix-support-card">
          <div className="pix-qr-frame">
            <img
              src={PIX_QR_SRC}
              alt="QR Code Pix para contribuir com o desenvolvimento do ResumoSelect"
              width={184}
              height={184}
            />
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
                  : 'Código Pix Copia e Cola copiado. Cole no app do seu banco.'}
              </p>
            )}

            <small className="pix-support-note">
              Contribuição 100% voluntária · Desenvolvido por <strong>{AUTHOR_HANDLE}</strong>
            </small>
          </div>
        </div>
      </div>
    </Modal>
  )
}
