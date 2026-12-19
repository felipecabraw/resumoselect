import {
  ArrowCounterClockwise,
  DownloadSimple,
  FilePdf,
  FileText,
  Keyboard,
  ListNumbers,
  Monitor,
} from '@phosphor-icons/react'

import type { SaveState, ShortcutSettings, SummaryDocument } from '../types'

function documentWordCount(document: SummaryDocument) {
  const words = document.blocks
    .flatMap((block) =>
      block.kind === 'text'
        ? [block.content, ...(block.items ?? []).flatMap((item) => (item.kind === 'text' ? [item.content] : []))]
        : [],
    )
    .join(' ')
    .trim()
  return words ? words.split(/\s+/u).length : 0
}

function estimatePageCount(document: SummaryDocument) {
  const images = document.blocks.reduce(
    (total, block) =>
      total +
      (block.kind === 'image'
        ? 1
        : block.kind === 'text'
          ? (block.items ?? []).filter((item) => item.kind === 'image').length
          : 0),
    0,
  )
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
  const saveLabel =
    saveState === 'saving'
      ? 'Salvando…'
      : saveState === 'error'
        ? 'Falha ao salvar'
        : saveState === 'saved'
          ? 'Salvo'
          : 'Pronto'

  const wordCount = activeDocument ? documentWordCount(activeDocument) : 0
  const pageCount = activeDocument ? estimatePageCount(activeDocument) : 0

  return (
    <header className="topbar">
      <div className="document-stats">
        <div className="document-stats-title-row">
          <strong title={activeDocument?.title ?? 'Nenhum documento ativo'}>
            {activeDocument?.title ?? 'Nenhum documento ativo'}
          </strong>
          {activeDocument && (
            <span className={`save-indicator ${saveState}`} role="status" aria-live="polite">
              <span className="save-indicator-dot" aria-hidden="true" />
              {saveLabel}
            </span>
          )}
        </div>
        <span className="document-stats-meta">
          {activeDocument
            ? `${activeDocument.blocks.length} ${activeDocument.blocks.length === 1 ? 'bloco' : 'blocos'} · ${wordCount} palavras · ~${pageCount} pág.`
            : 'Crie ou abra um resumo para iniciar a captura'}
        </span>
      </div>

      <div className="toolbar-actions toolbar-actions--inline" aria-label="Ações do documento">
        <div className="toolbar-group toolbar-group--capture" aria-label="Ações de captura">
          <button
            className={`toolbar-action--shortcuts ${shortcutsEnabled ? 'is-enabled' : ''}`}
            aria-pressed={shortcutsEnabled}
            disabled={captureDisabled}
            onClick={onToggleShortcuts}
            title={shortcutsEnabled ? 'Desativar atalhos globais' : 'Ativar atalhos globais'}
          >
            <span className="shortcut-switch-dot" aria-hidden="true" />
            Atalhos
          </button>
          <button
            className="toolbar-action--text"
            disabled={captureDisabled}
            onClick={onCaptureText}
            title={`Capturar texto (${shortcuts.text})`}
          >
            <Keyboard aria-hidden="true" size={15} weight="regular" />
            Texto
          </button>
          <button
            className="toolbar-action--image"
            disabled={captureDisabled}
            onClick={onCaptureImage}
            title={`Capturar imagem (${shortcuts.image})`}
          >
            <Monitor aria-hidden="true" size={15} weight="regular" />
            Imagem
          </button>
          <button
            className="toolbar-action--topic"
            disabled={captureDisabled}
            onClick={onCreateTopic}
            title={`Novo ${topicShortcutLabel.toLowerCase()} (${shortcuts.topic})`}
          >
            <ListNumbers aria-hidden="true" size={15} weight="regular" />
            {topicShortcutLabel}
          </button>
          <button
            className="toolbar-action--undo toolbar-action--icon-only"
            disabled={captureDisabled}
            onClick={onUndo}
            title={`Desfazer (${shortcuts.undo})`}
            aria-label={`Desfazer (${shortcuts.undo})`}
          >
            <ArrowCounterClockwise aria-hidden="true" size={15} weight="regular" />
          </button>
        </div>

        <div className="toolbar-group toolbar-group--export" aria-label="Ações de exportação">
          <button
            className="toolbar-action--export toolbar-action--docx"
            disabled={exportDisabled}
            onClick={onExportDocx}
            title="Exportar em Word (DOCX)"
          >
            <FileText aria-hidden="true" size={15} weight="duotone" />
            DOCX
          </button>
          <button
            className="toolbar-action--export toolbar-action--pdf"
            disabled={exportDisabled}
            onClick={onExportPdf}
            title="Exportar em PDF"
          >
            <FilePdf aria-hidden="true" size={15} weight="duotone" />
            PDF
          </button>
          <button
            disabled={exportDisabled}
            className="primary-action toolbar-action--finish"
            onClick={onFinish}
          >
            <DownloadSimple aria-hidden="true" size={15} weight="bold" />
            {isExporting ? 'Finalizando…' : 'Finalizar'}
          </button>
        </div>
      </div>
    </header>
  )
}
