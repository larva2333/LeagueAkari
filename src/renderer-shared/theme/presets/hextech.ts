import { createColorPreset } from './color-preset.ts'

export const hextechLight = createColorPreset({
  accent: '#8f6f2e',
  accentHover: '#7a5d22',
  accentPressed: '#664d1a',
  onAccent: '#ffffff',

  background: '#f6f3ec',
  surface: '#fcfaf5',
  raised: '#ffffff',
  sidebar: '#eae3d3',
  text: '#2d261c',
  secondaryText: '#4c4132',
  mutedText: '#6f614d',
  tint: [143, 111, 46],

  success: '#1f7068',
  warning: '#9e6210',
  error: '#b43b49',
  win: '#2f9e93',
  loss: '#c95664'
})

export const hextechDark = createColorPreset({
  accent: '#c8aa6e',
  accentHover: '#dbc28c',
  accentPressed: '#b29354',
  onAccent: '#14110b',

  background: '#0d1420',
  surface: '#151f30',
  raised: '#1b283d',
  sidebar: '#0a101a',
  text: '#f0e6d2',
  secondaryText: '#c8beaa',
  mutedText: '#968d7d',
  tint: [200, 170, 110],

  success: '#3ec7b6',
  warning: '#e6b85c',
  error: '#ef717e',
  win: '#2aa69a',
  loss: '#cc4e5c'
})
