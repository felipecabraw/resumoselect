import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Heart, QrCode, X } from 'lucide-react'
import QRCode from 'qrcode'
import { donationConfig } from '../config/donation'
import { createPixPayload } from '../lib/pix'

const pixPayload = createPixPayload({
  key: donationConfig.pixKey,
  receiverName: donationConfig.receiverName,
  receiverCity: donationConfig.receiverCity,
  description: donationConfig.description,
})

export function DonationCard({ onOpen }: { onOpen: () => void }) {
  return (
    <section className="donation-card">
      <span className="donation-icon"><Heart size={17} /></span>
      <div><h2>Apoie o projeto</h2><p>O ResumoSelect é gratuito e aberto. Doações ajudam a manter as atualizações.</p></div>
      <button onClick={onOpen}><QrCode size={15} /> Ver Pix</button>
    </section>
  )
}

export function DonationDialog({ onClose, afterExport = false }: { onClose: () => void; afterExport?: boolean }) {
  const [qrCode, setQrCode] = useState('')
  const [copied, setCopied] = useState(false)
  const [feedback, setFeedback] = useState('')
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const onCloseRef = useRef(onClose)
  const configured = Boolean(pixPayload)
  const title = useMemo(() => afterExport ? 'Obrigado por usar o ResumoSelect' : 'Apoie o ResumoSelect', [afterExport])

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!pixPayload) return
    void QRCode.toDataURL(pixPayload, { width: 320, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#112c27', light: '#ffffff' } })
      .then(setQrCode)
      .catch(() => setFeedback('Não foi possível gerar o QR Code. Você ainda pode copiar a chave Pix.'))
  }, [])

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null
    dialogRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
      if (event.key !== 'Tab' || !dialogRef.current) return
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>('button, [href], input, [tabindex]:not([tabindex="-1"])')]
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable.at(-1)!
      if (event.shiftKey && document.activeElement === first) { last.focus(); event.preventDefault() }
      if (!event.shiftKey && document.activeElement === last) { first.focus(); event.preventDefault() }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => { window.removeEventListener('keydown', handleKeyDown); previousFocus?.focus() }
  }, [])

  const copyPix = async () => {
    if (!pixPayload) return
    try {
      await navigator.clipboard.writeText(pixPayload)
      setCopied(true)
      setFeedback('Código Pix copiado para a área de transferência.')
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setFeedback('Não foi possível copiar automaticamente. Selecione a chave Pix exibida na tela.')
    }
  }

  return (
    <div className="dialog-layer" role="presentation" onMouseDown={onClose}>
      <div ref={dialogRef} className="app-dialog donation-dialog" role="dialog" aria-modal="true" aria-labelledby="donation-title" aria-describedby="donation-description" onMouseDown={(event) => event.stopPropagation()}>
        <button className="donation-close" onClick={onClose} aria-label="Fechar"><X size={17} /></button>
        <div className="donation-heading"><span><Heart size={22} /></span><div><small>{afterExport ? 'Resumo finalizado' : 'Projeto open source'}</small><h2 id="donation-title">{title}</h2></div></div>
        <p id="donation-description">{afterExport ? 'Seu arquivo foi salvo. Se o aplicativo ajudou no seu trabalho, considere fazer uma contribuição voluntária para manter o projeto ativo.' : 'Toda contribuição é voluntária e ajuda no desenvolvimento, correções e novas versões do aplicativo.'}</p>
        {configured ? (
          <div className="donation-content">
            <div className="pix-qr">{qrCode ? <img src={qrCode} alt="QR Code Pix para apoiar o ResumoSelect" /> : <span>Gerando QR Code…</span>}</div>
            <div className="pix-details"><span>Pix copia e cola</span><strong>{donationConfig.pixKey}</strong><small>Recebedor: {donationConfig.receiverName}</small><small>Cidade: {donationConfig.receiverCity}</small><button onClick={() => void copyPix()}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? 'Pix copiado' : 'Copiar código Pix'}</button></div>
          </div>
        ) : (
          <p className="donation-unconfigured">Os dados do Pix ainda precisam ser configurados pelo criador.</p>
        )}
        {feedback && <p className="dialog-feedback" role="status" aria-live="polite">{feedback}</p>}
        <footer><span>Obrigado por apoiar software aberto.</span><button className="secondary-button" onClick={onClose}>Continuar</button></footer>
      </div>
    </div>
  )
}
