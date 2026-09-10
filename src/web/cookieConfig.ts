import * as CookieConsentFramework from 'vanilla-cookieconsent'
import { setAnalyticsConsent } from './analytics'

type CookieConfig = Parameters<typeof CookieConsentFramework.run>[0]
let initialization: Promise<void> | null = null

function applyChoice() {
  setAnalyticsConsent(CookieConsentFramework.acceptedCategory('analytics') ? 'granted' : 'denied')
}

export function createCookieConfig(): CookieConfig {
  return {
    mode: 'opt-in', revision: 1, autoClearCookies: true, disablePageInteraction: false, hideFromBots: true,
    guiOptions: {
      consentModal: { layout: 'bar inline', position: 'bottom', equalWeightButtons: true },
      preferencesModal: { layout: 'box', equalWeightButtons: true },
    },
    cookie: { name: 'resumoselect_cookie_consent', expiresAfterDays: 182, sameSite: 'Lax' },
    categories: {
      necessary: { enabled: true, readOnly: true },
      analytics: { autoClear: { cookies: [{ name: /^_ga/ }] } },
    },
    onConsent: applyChoice,
    onChange: applyChoice,
    language: {
      default: 'pt-BR',
      translations: {
        'pt-BR': {
          consentModal: {
            label: 'Aviso de cookies', title: 'Cookies no ResumoSelect',
            description: 'Usamos cookies essenciais para manter suas preferências e, com sua escolha, cookies opcionais para entender o uso das páginas públicas. Você pode continuar usando o site se recusar.',
            acceptAllBtn: 'Aceitar opcionais', acceptNecessaryBtn: 'Somente necessários', showPreferencesBtn: 'Personalizar',
            footer: '<a href="/privacidade">Privacidade</a><a href="/termos">Termos de Uso</a>',
          },
          preferencesModal: {
            title: 'Preferências de cookies', acceptAllBtn: 'Aceitar opcionais', acceptNecessaryBtn: 'Usar somente necessários',
            savePreferencesBtn: 'Salvar preferências', closeIconLabel: 'Fechar preferências', serviceCounterLabel: 'serviço|serviços',
            sections: [
              { title: 'Escolha como o site usa cookies', description: 'Os cookies necessários mantêm funções básicas. Os opcionais ajudam a medir visitas às páginas públicas e só funcionam quando você permite.' },
              { title: 'Cookies necessários', description: 'Guardam sua sessão e suas preferências de funcionamento. Não podem ser desativados pelo painel.', linkedCategory: 'necessary' },
              { title: 'Cookies opcionais', description: 'Ajudam a entender quais páginas públicas são mais acessadas. Não medem documentos, conta, checkout nem recuperação de senha.', linkedCategory: 'analytics' },
            ],
          },
        },
      },
    },
  }
}

export function initializeCookieConsent() {
  initialization ??= CookieConsentFramework.run(createCookieConfig())
  return initialization
}
