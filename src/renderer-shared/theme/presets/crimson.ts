import { createColorPreset } from './color-preset.ts'

export const crimsonLight = createColorPreset({
  accent: '#b8354d',
  accentHover: '#9f2a40',
  accentPressed: '#872235',
  onAccent: '#ffffff',

  background: '#faf2f3',
  surface: '#fffafb',
  raised: '#ffffff',
  sidebar: '#efe0e3',
  text: '#3b2227',
  secondaryText: '#5e3c43',
  mutedText: '#7f5a61',
  tint: [168, 72, 92],

  success: '#1f746c',
  warning: '#9f5d15',
  error: '#bd3344',
  win: '#2f9e95',
  loss: '#c85063'
})

export const crimsonDark = createColorPreset({
  accent: '#ef6f82',
  accentHover: '#f58999',
  accentPressed: '#dc576b',
  onAccent: '#230d12',

  background: '#1d1417',
  surface: '#2a1c21',
  raised: '#342329',
  sidebar: '#170f12',
  text: '#f5ecee',
  secondaryText: '#d4c3c7',
  mutedText: '#a18b90',
  tint: [224, 128, 146],

  success: '#58c4b8',
  warning: '#f0b266',
  error: '#ff7d8e',
  win: '#399e94',
  loss: '#d1566a'
})
