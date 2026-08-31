import { useEffect, useRef, type ComponentProps } from 'react'
import type { CardPayment as OfficialCardPayment, Payment as OfficialPayment } from '@mercadopago/sdk-react'
import { getMercadoPagoConfiguration, getMercadoPagoInstance, type BrickController } from './mercadoPagoClient'

const mounts = new Map<string, Promise<void>>()

function enqueue(id: string, operation: () => Promise<void>) {
  const next = (mounts.get(id) ?? Promise.resolve()).catch(() => undefined).then(operation)
  mounts.set(id, next)
  void next.finally(() => { if (mounts.get(id) === next) mounts.delete(id) }).catch(() => undefined)
  return next
}

function useBrick(name: string, id: string, initialization: object, customization: object | undefined, callbacks: Record<string, unknown>) {
  const currentCallbacks = useRef(callbacks)
  useEffect(() => { currentCallbacks.current = callbacks })
  const config = getMercadoPagoConfiguration()
  useEffect(() => {
    let cancelled = false
    let controller: BrickController | undefined
    const fail = (reason: unknown) => {
      if (cancelled) return
      const detail = reason && typeof reason === 'object' ? reason as Record<string, unknown> : {}
      const candidate = detail.cause ?? detail.code
      const cause = typeof candidate === 'string' && /^[a-z0-9_.-]{1,100}$/iu.test(candidate)
        ? candidate : 'brick_initialization_failed'
      const onError = currentCallbacks.current.onError as ((error: object) => void) | undefined
      onError?.({ type: 'critical', cause, message: 'Não foi possível inicializar os campos seguros.' })
    }
    void enqueue(id, async () => {
      if (cancelled) return
      try {
        if (!config?.key) throw { code: 'public_key_missing' }
        const sdk = await getMercadoPagoInstance(config)
        if (cancelled) return
        const forwarded = Object.fromEntries(Object.keys(currentCallbacks.current).map(key => [key, (...args: unknown[]) => {
          if (cancelled) return
          const callback = currentCallbacks.current[key] as ((...values: unknown[]) => unknown) | undefined
          return callback?.(...args)
        }]))
        const created = await sdk.bricks().create(name, id, { initialization, customization, callbacks: forwarded })
        if (!created) throw { code: 'brick_initialization_failed' }
        controller = created
      } catch (error) { fail(error) }
    })
    return () => {
      cancelled = true
      void enqueue(id, async () => { await controller?.unmount() }).catch(() => undefined)
    }
  }, [config, customization, id, initialization, name])
}

export function CardPayment(props: ComponentProps<typeof OfficialCardPayment>) {
  const { id = 'cardPaymentBrick_container', initialization, customization } = props
  useBrick('cardPayment', id, initialization, customization, { onSubmit: props.onSubmit, onReady: props.onReady, onError: props.onError, onBinChange: props.onBinChange })
  return <div id={id} />
}

export function Payment(props: ComponentProps<typeof OfficialPayment>) {
  const { id = 'paymentBrick_container', initialization, customization } = props
  useBrick('payment', id, initialization, customization, { onSubmit: props.onSubmit, onReady: props.onReady, onError: props.onError })
  return <div id={id} />
}
