// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  fetchAdminAnnouncements: vi.fn(),
  createAdminAnnouncement: vi.fn(),
  updateAdminAnnouncement: vi.fn(),
  deleteAdminAnnouncement: vi.fn(),
}))

vi.mock('../lib/announcements', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/announcements')>()
  return {
    ...actual,
    fetchAdminAnnouncements: mocks.fetchAdminAnnouncements,
    createAdminAnnouncement: mocks.createAdminAnnouncement,
    updateAdminAnnouncement: mocks.updateAdminAnnouncement,
    deleteAdminAnnouncement: mocks.deleteAdminAnnouncement,
  }
})

vi.mock('./MetricsDashboard', () => ({
  MetricsDashboard: () => <div data-testid="embedded-metrics">Painel de Métricas Embutido</div>,
}))

import { AdminPanel } from './AdminPanel'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement | null = null
let unmount: (() => void) | null = null

async function flush() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

function setInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

afterEach(() => {
  if (unmount) act(unmount)
  container?.remove()
  container = null
  unmount = null
  vi.clearAllMocks()
})

describe('AdminPanel', () => {
  it('blocks non-admin students from accessing the admin panel', () => {
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <AdminPanel userEmail="aluno@example.com" isAdmin={false} onSignOut={vi.fn()} />,
      )
    })

    expect(container.textContent).toContain('Acesso restrito ao Painel do Admin')
    expect(container.querySelector('[data-testid="embedded-metrics"]')).toBeNull()
  })

  it('allows creator admin to view metrics and publish a manual announcement', async () => {
    mocks.fetchAdminAnnouncements.mockResolvedValue([])
    mocks.createAdminAnnouncement.mockResolvedValue({
      id: 'new-notice-1',
      title: 'Aviso teste manual',
      body: 'Conteúdo publicado pelo criador.',
      category: 'aviso',
      version: '0.6.4',
      pinned: true,
      published: true,
      createdAt: '2026-12-26T12:00:00.000Z',
      updatedAt: '2026-12-26T12:00:00.000Z',
      source: 'admin',
    })

    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <AdminPanel userEmail="felipecabraw@gmail.com" isAdmin={true} onSignOut={vi.fn()} />,
      )
    })

    expect(container.querySelector('[data-testid="embedded-metrics"]')).not.toBeNull()

    const announcementsTab = [...container.querySelectorAll<HTMLButtonElement>('button[role="tab"]')]
      .find((btn) => btn.textContent?.includes('Publicar avisos'))
    expect(announcementsTab).toBeDefined()

    act(() => { announcementsTab?.click() })
    await flush()

    const titleInput = container.querySelector<HTMLInputElement>('input[type="text"]')!
    const bodyInput = container.querySelector<HTMLTextAreaElement>('textarea')!
    act(() => {
      setInputValue(titleInput, 'Aviso teste manual')
      setInputValue(bodyInput, 'Conteúdo publicado pelo criador.')
    })

    await act(async () => {
      container?.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(mocks.createAdminAnnouncement).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Aviso teste manual',
        body: 'Conteúdo publicado pelo criador.',
        category: 'aviso',
        published: true,
      }),
    )
    expect(container.textContent).toContain('Aviso teste manual')
  })
})
