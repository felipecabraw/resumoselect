import {
  Download,
  FileArchive,
  FileText,
  Keyboard,
  ListOrdered,
  MonitorDown,
  RotateCcw,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react'

import type { SaveState, ShortcutSettings, SummaryDocument } from '../types'

function documentWordCount(document: SummaryDocument) {
  const words = document.blocks.flatMap((block) => block.kind === 'text' ? [block.content, ...(block.items ?? []).flatMap((item) => item.kind === 'text' ? [item.content] : [])] : []).join(' ').trim()
  return words ? words.split(/\s+/u).length : 0
}

function estimatePageCount(document: SummaryDocument) {
  const images = document.blocks.reduce((total, block) => total + (block.kind === 'image' ? 1 : block.kind === 'text' ? (block.items ?? []).filter((item) => item.kind === 'image').length : 0), 0)
  return Math.max(1, Math.ceil(documentWordCount(document) / 520) + Math.floor(images / 3))
}

const topicShortcutLabel = 'T\u00f3pico'

type Props = {
  activeDocument: SummaryDocument | null
  shortcutsEnabled: boolean
  shortcuts: ShortcutSettings
  onToggleShortcuts: () => void
  onCaptureText: () => void
  onCaptureImage: () => void
  onCreateTopic: () => void
  onUndo: () => void
  onExportDocx: () => void
  onExportPdf: () => void
  onFinish: () => void
  readOnly: boolean
  canExport: boolean
  isExporting: boolean
  saveState: SaveState
}

export function Toolbar({
  activeDocument,
  shortcutsEnabled,
  shortcuts,
  onToggleShortcuts,
  onCaptureText,
  onCaptureImage,
  onCreateTopic,
  onUndo,
  onExportDocx,
  onExportPdf,
  onFinish,
  readOnly,
  canExport,
  isExporting,
  saveState,
}: Props) {
  const captureDisabled = !activeDocument || readOnly || isExporting
  const exportDisabled = !activeDocument || !canExport || isExporting
  const saveLabel = saveState === 'saving' ? 'Salvando…' : saveState === 'error' ? 'Falha ao salvar' : saveState === 'saved' ? 'Salvo' : 'Pronto'

  return (
    <header className="topbar">
      <div className="document-stats">
        <strong>{activeDocument?.title ?? 'Nenhum documento ativo'}</strong>
        <span>
          {activeDocument
            ? `${activeDocument.blocks.length} blocos - ${documentWordCount(activeDocument)} palavras - ${estimatePageCount(activeDocument)} pag.`
            : 'Crie um documento para ativar a captura'}
        </span>
        {activeDocument && <span className={`save-indicator ${saveState}`} role="status" aria-live="polite">{saveLabel}</span>}
      </div>

      <div className="toolbar-actions">
        <button disabled={captureDisabled} onClick={onToggleShortcuts} title="Ativar ou desativar atalhos">
          {shortcutsEnabled ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
          Atalhos
        </button>
        <button disabled={captureDisabled} onClick={onCaptureText} title={`Capturar texto (${shortcuts.text})`}>
          <Keyboard size={18} />
          Texto
        </button>
        <button disabled={captureDisabled} onClick={onCaptureImage} title={`Capturar imagem (${shortcuts.image})`}>
          <MonitorDown size={18} />
          Imagem
        </button>
        <button disabled={captureDisabled} onClick={onCreateTopic} title={`Novo ${topicShortcutLabel.toLowerCase()} (${shortcuts.topic})`}>
          <ListOrdered size={18} />
          {topicShortcutLabel}
        </button>
        <button disabled={captureDisabled} onClick={onUndo} title={`Desfazer (${shortcuts.undo})`}>
          <RotateCcw size={18} />
        </button>
        <button disabled={exportDisabled} onClick={onExportDocx} title="Exportar DOCX">
          <FileText size={18} />
          DOCX
        </button>
        <button disabled={exportDisabled} onClick={onExportPdf} title="Exportar PDF">
          <FileArchive size={18} />
          PDF
        </button>
        <button disabled={exportDisabled} className="primary-action" onClick={onFinish}>
          <Download size={18} />
          {isExporting ? 'Finalizando…' : 'Finalizar'}
        </button>
      </div>
    </header>
  )
}
