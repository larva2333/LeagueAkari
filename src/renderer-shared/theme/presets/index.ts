import type { ThemePalette } from '@shared/types/app-theme'

import { aurora, auroraLight } from './aurora.ts'
import type { ThemePreset } from './base'
import { butter, butterDark } from './butter.ts'
import { crimsonDark, crimsonLight } from './crimson.ts'
import { cyber } from './cyber.ts'
import { dark } from './dark.ts'
import { espressoDark, espressoLight } from './espresso.ts'
import { graphite, graphiteLight } from './graphite.ts'
import { hextechDark, hextechLight } from './hextech.ts'
import { light } from './light.ts'
import { mint, mintDark } from './mint.ts'
import { oceanDark, oceanLight } from './ocean.ts'
import { sakuraDark, sakuraLight } from './sakura.ts'

export const themePresets: Record<ThemePalette, ThemePreset> = {
  light,
  dark,
  graphite,
  graphiteLight,
  cyber,
  hextechLight,
  hextechDark,
  oceanLight,
  oceanDark,
  crimsonLight,
  crimsonDark,
  espressoLight,
  espressoDark,
  sakuraLight,
  sakuraDark,
  butter,
  butterDark,
  mint,
  mintDark,
  auroraLight,
  aurora
}
