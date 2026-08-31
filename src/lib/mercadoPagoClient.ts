import { loadMercadoPago } from '@mercadopago/sdk-js'

export type BrickController = { unmount: () => void | Promise<void> }
type MercadoPago = { bricks: () => { create: (name: string, id: string, settings: object) => Promise<BrickController | null> } }
type Options = { locale: string }
type Configuration = { key: string; options: Options }
let configuration: Configuration | undefined
const instances = new WeakMap<Configuration, Promise<MercadoPago>>()

export function initMercadoPago(key: string, options: Options) {
  if (configuration?.key === key && configuration.options.locale === options.locale) return
  configuration = { key, options }
}

export function getMercadoPagoConfiguration() { return configuration }

export function getMercadoPagoInstance(config: Configuration): Promise<MercadoPago> {
  let instance = instances.get(config)
  if (!instance) {
    instance = loadMercadoPago().then(() => {
      const Constructor = (window as unknown as { MercadoPago: new (key: string, options: Options) => MercadoPago }).MercadoPago
      return new Constructor(config.key, config.options)
    }).catch((error: unknown) => {
      instances.delete(config)
      throw error
    })
    instances.set(config, instance)
  }
  return instance
}
