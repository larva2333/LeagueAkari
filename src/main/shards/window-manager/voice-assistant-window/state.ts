import { Rectangle } from 'electron'
import { makeAutoObservable, observableRef } from 'mobx'

import type { VoiceAssistantDockEdge } from '@shared/shards/voice-assistant'

export class VoiceAssistantWindowSettings {
  pinned = true
  opacity = 1
  docked = false
  dockEdge: VoiceAssistantDockEdge = ''
  visible = true

  setPinned(value: boolean) {
    this.pinned = value
  }

  setOpacity(value: number) {
    this.opacity = value
  }

  setDocked(value: boolean) {
    this.docked = value
  }

  setDockEdge(value: VoiceAssistantDockEdge) {
    this.dockEdge = value
  }

  setVisible(value: boolean) {
    this.visible = value
  }

  constructor() {
    makeAutoObservable(this)
  }
}

export class VoiceAssistantWindowState {
  status: 'normal' | 'maximized' | 'minimized' = 'normal'
  focus: 'focused' | 'blurred' = 'blurred'
  ready = false
  show = false
  trackedBounds: Rectangle | null = null

  setStatus(status: 'normal' | 'maximized' | 'minimized') {
    this.status = status
  }

  setReady(ready: boolean) {
    this.ready = ready
  }

  setShow(show: boolean) {
    this.show = show
  }

  setTrackedBounds(bounds: Rectangle | null) {
    this.trackedBounds = bounds
  }

  constructor() {
    makeAutoObservable(this, {
      trackedBounds: observableRef
    })
  }
}
