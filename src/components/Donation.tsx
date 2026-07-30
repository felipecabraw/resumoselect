import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Heart, QrCode, X } from 'lucide-react'

const donationQrCode = '/donation-pix-qr.png'
const pixCopyPaste = '00020126570014br.gov.bcb.pix0111048648174300220Resumoselect_Doacoes5204000053039865802BR5925FELIPE_CABRAL_FAGUNDES_BE6005NATAL62160512Resumoselect6304EF5F'

export function DonationCard({ onOpen }: { onOpen: () => void }) {
  return (
    <section className="donation-card">
      <span className="donation-icon"><Heart size={17} /></span>
      <div><h2>Apoie o projeto</h2><p>Contribuições voluntárias ajudam nos testes e nas próximas atualizações.</p></div>
      <button onClick={onOpen}><QrCode size={15} /> Ver Pix</button>
    </section>
  )
}

export function DonationDialog({ onClose, afterExport = false }: { onClose: () => void; afterExport?: boolean }) {
  const [copied, setCopied] = useState(false)
  const [feedback, setFeedback] = useState('')
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const onCloseRef = useRef(onClose)
  const title = useMemo(() => afterExport ? 'Obrigado por usar o ResumoSelect' : 'Apoie o ResumoSelect', [afterExport])

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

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
    try {
      await navigator.clipboard.writeText(pixCopyPaste)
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
        <div className="donation-heading"><span><Heart size={22} /></span><div><small>{afterExport ? 'Resumo finalizado' : 'Apoio voluntário'}</small><h2 id="donation-title">{title}</h2></div></div>
        <p id="donation-description">{afterExport ? 'Seu arquivo foi salvo. Se o aplicativo ajudou no seu trabalho, considere fazer uma contribuição voluntária para manter o projeto ativo.' : 'Toda contribuição é voluntária e ajuda no desenvolvimento, correções e novas versões do aplicativo.'}</p>
        <div className="donation-content donation-content--qr-only">
          <div className="pix-qr"><img src={donationQrCode} alt="QR Code Pix para apoiar o ResumoSelect" /></div>
          <div className="pix-details">
            <span>Pix copia e cola</span>
            <code>{pixCopyPaste}</code>
            <button onClick={() => void copyPix()}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? 'Pix copiado' : 'Copiar código Pix'}</button>
          </div>
        </div>
        {feedback && <p className="dialog-feedback" role="status" aria-live="polite">{feedback}</p>}
        <footer><span>Obrigado por apoiar o desenvolvimento.</span><button className="secondary-button" onClick={onClose}>Continuar</button></footer>
      </div>
    </div>
  )
}
