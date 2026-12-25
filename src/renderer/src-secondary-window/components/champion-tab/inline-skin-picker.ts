import type { ComputedRef, InjectionKey } from 'vue'

export interface InlineSkinPickerContext {
  championId: ComputedRef<number | null>
  splashPath: ComputedRef<string | null>
  setSplashPath: (path: string | null) => void
}

export const INLINE_SKIN_PICKER_KEY: InjectionKey<InlineSkinPickerContext> =
  Symbol('inline-skin-picker')
