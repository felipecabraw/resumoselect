// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CloudSyncDialog } from './CloudSyncDialog'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let container: HTMLDivElement | null = null
let previousShow: PropertyDescriptor | undefined
let previousClose: PropertyDescriptor | undefined

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount()
    })
    root = null
  }
  container?.remove()
  container = null
  if (previousShow) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', previousShow)
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  if (previousClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', previousClose)
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
})

describe('CloudSyncDialog', () => {
  it('allows selecting legacy local documents for explicit migration and opening conflict copies', async () => {
    previousShow = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal')
    previousClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close')
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute('open', '')
      },
    })
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute('open')
      },
    })

    const onMigrateLegacy = vi.fn(async () => undefined)
    const onOpenDocument = vi.fn()
    const onDismissConflict = vi.fn()
    const onSyncNow = vi.fn(async () => undefined)

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    act(() => {
      root?.render(
        <CloudSyncDialog
          open
          email="aluno@exemplo.com"
          snapshot={{
            status: 'conflict',
            accountId: '550e8400-e29b-41d4-a716-446655440000',
            pendingCount: 0,
            lastSyncedAt: '2026-12-09T12:00:00.000Z',
            lastError: null,
            conflicts: [
              {
                id: 'c1',
                originalDocumentId: 'doc-1',
                originalTitle: 'Biologia Celular',
                conflictCopyId: 'doc-1-copy',
                conflictCopyTitle: 'Biologia Celular (Cópia de conflito)',
                detectedAt: '2026-12-09T12:00:00.000Z',
              },
            ],
            legacyDocuments: [
              {
                id: 'leg-1',
                title: 'Química Orgânica',
                updatedAt: '2026-12-08T10:00:00.000Z',
                blockCount: 4,
                folderName: 'Química',
              },
            ],
          }}
          onClose={vi.fn()}
          onSyncNow={onSyncNow}
          onOpenDocument={onOpenDocument}
          onDismissConflict={onDismissConflict}
          onMigrateLegacy={onMigrateLegacy}
        />,
      )
    })

    const openCopyBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Abrir cópia'),
    )
    expect(openCopyBtn).toBeTruthy()
    act(() => {
      openCopyBtn?.click()
    })
    expect(onOpenDocument).toHaveBeenCalledWith('doc-1-copy')

    const checkbox = container.querySelector<HTMLInputElement>(
      '.cloud-sync-legacy-list input[type="checkbox"]',
    )
    expect(checkbox).toBeTruthy()
    act(() => {
      checkbox?.click()
    })

    const migrateBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Enviar 1 selecionado(s)'),
    )
    expect(migrateBtn).toBeTruthy()
    await act(async () => {
      migrateBtn?.click()
    })
    expect(onMigrateLegacy).toHaveBeenCalledWith(['leg-1'])
  })
})
