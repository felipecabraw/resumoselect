/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GA_MEASUREMENT_ID?: string
  readonly VITE_LANDING_DOWNLOAD_URL?: string
  readonly VITE_LANDING_PURCHASE_URL?: string
  readonly VITE_LANDING_MONTHLY_PURCHASE_URL?: string
  readonly VITE_LANDING_ANNUAL_PURCHASE_URL?: string
  readonly VITE_WEB_APP_URL?: string
  readonly VITE_SUPABASE_DISABLED?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare const __APP_VERSION__: string
declare const __APP_EDITION__: 'oss' | 'pro'
