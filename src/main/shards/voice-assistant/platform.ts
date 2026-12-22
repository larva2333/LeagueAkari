export function shouldRunVoiceAssistant(platform: NodeJS.Platform = process.platform): boolean {
  return platform === 'win32'
}
