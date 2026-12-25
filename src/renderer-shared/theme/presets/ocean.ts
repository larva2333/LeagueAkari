import { createColorPreset } from './color-preset.ts'

export const oceanLight = createColorPreset({
  accent: '#1f6fa5',
  accentHover: '#195d8c',
  accentPressed: '#144c73',
  onAccent: '#ffffff',

  background: '#f0f5fa',
  surface: '#f9fcff',
  raised: '#ffffff',
  sidebar: '#dfeaf4',
  text: '#1c2d3e',
  secondaryText: '#385068',
  mutedText: '#58718a',
  tint: [58, 114, 162],

  success: '#1c7c6a',
  warning: '#9c6614',
  error: '#b84255',
  win: '#2ba18b',
  loss: '#c75c6e'
})

export const oceanDark = createColorPreset({
  accent: '#4da8da',
  accentHover: '#6ebce6',
  accentPressed: '#3791c2',
  onAccent: '#091722',

  background: '#0f1924',
  surface: '#162435',
  raised: '#1d2f44',
  sidebar: '#0b141d',
  text: '#eaf2f8',
  secondaryText: '#b8cce0',
  mutedText: '#7f97b0',
  tint: [110, 168, 214],

  success: '#4cc9a6',
  warning: '#eeba63',
  error: '#f27988',
  win: '#2ea889',
  loss: '#cf5769'
})
