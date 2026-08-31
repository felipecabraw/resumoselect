// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const sdk = vi.hoisted(() => ({ load: vi.fn(), create: vi.fn() }))
vi.mock('@mercadopago/sdk-js', () => ({ loadMercadoPago: sdk.load }))
import { CardPayment, initMercadoPago } from './mercadoPagoSdk'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root
let container: HTMLDivElement
let serial = 0
const initialization = { amount: 19.9 }
beforeEach(() => {
  sdk.load.mockReset().mockResolvedValue(undefined)
  sdk.create.mockReset()
  vi.stubGlobal('MercadoPago', class { bricks() { return { create: sdk.create } } })
  initMercadoPago(`test-key-${++serial}`, { locale: 'pt-BR' })
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
  vi.unstubAllGlobals()
})
async function render(onReady = vi.fn(), onError = vi.fn()) {
  await act(async () => {
    root.render(<StrictMode><CardPayment id="secure-card-test" initialization={initialization} onReady={onReady} onError={onError} onSubmit={async () => undefined} /></StrictMode>)
  })
}
describe('secure Brick lifecycle', () => {
  it('reports a null controller returned by the provider on initialization failure', async () => {
    sdk.create.mockResolvedValue(null)
    const onError = vi.fn()
    await render(undefined, onError)
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ cause: 'brick_initialization_failed' }))
  })
  it('reports rejected creation without relying on a provider callback', async () => {
    sdk.create.mockRejectedValue({ cause: 'invalid_public_key', message: 'provider detail that must stay private' })
    const onError = vi.fn()
    await render(undefined, onError)
    expect(onError).toHaveBeenCalledWith({ type: 'critical', cause: 'invalid_public_key', message: 'Não foi possível inicializar os campos seguros.' })
  })
  it('keeps secure fields mounted when parent callbacks change', async () => {
    const unmount = vi.fn()
    sdk.create.mockResolvedValue({ unmount })
    await render()
    await render(vi.fn())
    expect(sdk.create).toHaveBeenCalledTimes(1)
    expect(unmount).not.toHaveBeenCalled()
  })
  it('cleans up a controller that finishes creating after navigation', async () => {
    let finish!: (controller: { unmount: () => void }) => void
    sdk.create.mockReturnValue(new Promise(resolve => { finish = resolve }))
    const unmount = vi.fn()
    await render()
    await act(async () => { root.render(null) })
    await act(async () => { finish({ unmount }) })
    expect(unmount).toHaveBeenCalledTimes(1)
  })
})
