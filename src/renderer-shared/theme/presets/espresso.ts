import { createColorPreset } from './color-preset.ts'

export const espressoLight = createColorPreset({
  accent: '#9c5d33',
  accentHover: '#854d28',
  accentPressed: '#6e3e20',
  onAccent: '#ffffff',

  background: '#f7f2ec',
  surface: '#fcf9f5',
  raised: '#ffffff',
  sidebar: '#ebe2d7',
  text: '#36281f',
  secondaryText: '#594538',
  mutedText: '#7a6354',
  tint: [142, 102, 74],

  success: '#327058',
  warning: '#a46418',
  error: '#b34343',
  win: '#469778',
  loss: '#c25b5b'
})

export const espressoDark = createColorPreset({
  accent: '#d89a6c',
  accentHover: '#e5b088',
  accentPressed: '#c28254',
  onAccent: '#1f130a',

  background: '#1c1714',
  surface: '#27201c',
  raised: '#312823',
  sidebar: '#161210',
  text: '#f2ebe4',
  secondaryText: '#cfc1b5',
  mutedText: '#9c8b7e',
  tint: [200, 158, 126],

  success: '#6ab894',
  warning: '#ebb463',
  error: '#e87872',
  win: '#499874',
  loss: '#c45e59'
})
