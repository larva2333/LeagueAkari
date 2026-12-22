export const VOICE_ASSISTANT_MAIN_NAMESPACE = 'voice-assistant-main'
export const VOICE_ASSISTANT_RENDERER_NAMESPACE = 'voice-assistant-renderer'

export type VoiceAssistantStatusTone = 'muted' | 'gold' | 'green' | 'red'
export type VoiceAssistantDockEdge = '' | 'left' | 'right' | 'top' | 'bottom'

export interface VoiceAssistantReplacementRule {
  a: string
  b: string
}

export interface VoiceAssistantPreviewResult {
  raw: string
  replaced: string
  sanitized: string
  finalMessage: string
}

export interface VoiceAssistantActionResult {
  ok: boolean
  error?: string
}

export const VOICE_ASSISTANT_DEFAULT_KEYWORDS = ['League of Legends', '英雄联盟']
