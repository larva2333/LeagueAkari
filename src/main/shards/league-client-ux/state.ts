import { UxCommandLine } from '@shared/shards/league-client-ux'
import { makeAutoObservable, observableStruct } from 'mobx'

export class LeagueClientUxSettings {
  useWmi = false
  autoFocusTopmostClient = true

  constructor() {
    makeAutoObservable(this)
  }

  setUseWmi(s: boolean) {
    this.useWmi = s
  }

  setAutoFocusTopmostClient(enabled: boolean) {
    this.autoFocusTopmostClient = enabled
  }
}

export class LeagueClientUxState {
  launchedClients: UxCommandLine[] = []

  /** 无法查询到 cmd 的情况，给出警告 */
  hasClientButNoCommandLine: boolean = false

  constructor() {
    makeAutoObservable(this, {
      launchedClients: observableStruct
    })
  }

  setLaunchedClients(c: UxCommandLine[]) {
    this.launchedClients = c
  }

  setHasClientButNoCommandLine(has: boolean) {
    this.hasClientButNoCommandLine = has
  }
}
