/// <reference types="electron-vite/node" />

// Build-time flags electron-vite inlines from MAIN_VITE_* environment variables.
interface ImportMetaEnv {
  /** 'true' only in CI release builds, which can install updates (ADR 0012). */
  readonly MAIN_VITE_AUTO_UPDATE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
