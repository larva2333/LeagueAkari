import type { LanMobileSnapshot } from '@shared/lan-mobile'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { LanMobileServerController } from './server-controller'

const snapshot: LanMobileSnapshot = {
  revision: 1,
  view: null,
  connected: false,
  gameflowPhase: null,
  allowApply: true,
  canApply: false,
  applyUnavailableReason: 'client-disconnected'
}
const disposables: Array<() => Promise<void>> = []

async function startServer() {
  const directory = await mkdtemp(path.join(tmpdir(), 'akari-lan-test-'))
  await mkdir(path.join(directory, 'assets'))
  await writeFile(path.join(directory, 'index.html'), '<main>Champion data</main>')
  await writeFile(path.join(directory, 'assets', 'mobile.js'), 'export const mobile = true')
  const execute = vi.fn().mockResolvedValue({ ok: true })
  const readAsset = vi
    .fn()
    .mockResolvedValue({ body: Buffer.from([1, 2, 3]), contentType: 'image/png' })
  const onClientCountChange = vi.fn()
  const server = new LanMobileServerController({
    rendererDirectory: directory,
    getSnapshot: () => snapshot,
    execute,
    readAsset,
    onClientCountChange
  })
  const started = await server.start(0)
  const origin = `http://127.0.0.1:${started.port}`
  disposables.push(async () => {
    await server.stop()
    if (
      path.dirname(path.resolve(directory)) !== path.resolve(tmpdir()) ||
      !path.basename(directory).startsWith('akari-lan-test-')
    ) {
      throw new Error('Refusing to remove a directory outside the test temporary directory')
    }
    await rm(directory, { recursive: true, force: true })
  })
  return { server, origin, started, execute, readAsset, onClientCountChange }
}

afterEach(async () => {
  for (const dispose of disposables.splice(0).reverse()) await dispose()
})

describe('LAN mobile HTTP service', () => {
  it('serves the phone app and handles state and commands without a token', async () => {
    const { origin, started, execute } = await startServer()
    expect(started.addresses[0]).not.toContain('token')
    const page = await fetch(origin)
    expect(await page.text()).toContain('Champion data')
    expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(await (await fetch(`${origin}/api/state`)).json()).toEqual(snapshot)
    const result = await fetch(`${origin}/api/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'refresh' })
    })
    expect(await result.json()).toEqual({ ok: true })
    expect(execute).toHaveBeenCalledWith({ type: 'refresh' })
  })

  it('rejects foreign origins, hostnames and arbitrary client/file requests', async () => {
    const { origin, readAsset } = await startServer()
    expect(
      (
        await fetch(`${origin}/api/state`, {
          headers: { Origin: 'https://example.com' }
        })
      ).status
    ).toBe(403)
    const foreignHostStatus = await new Promise<number>((resolve, reject) => {
      httpRequest(
        `${origin}/api/state`,
        {
          headers: { Host: 'attacker.example:23946' }
        },
        (response) => {
          response.resume()
          resolve(response.statusCode!)
        }
      )
        .on('error', reject)
        .end()
    })
    expect(foreignHostStatus).toBe(403)
    expect((await fetch(`${origin}/assets/../../package.json`)).status).toBe(404)
    expect((await fetch(`${origin}/main-window.html`)).status).toBe(404)
    expect(
      (
        await fetch(`${origin}/api/asset?path=${encodeURIComponent('/lol-perks/v1/pages')}`)
      ).status
    ).toBe(400)
    expect(
      (
        await fetch(
          `${origin}/api/asset?path=${encodeURIComponent('/lol-game-data/assets/../private.png')}`
        )
      ).status
    ).toBe(400)
    expect(readAsset).not.toHaveBeenCalled()
  })

  it('accepts only image assets and bounded, validated commands', async () => {
    const { origin, readAsset, execute } = await startServer()
    const assetPath = '/lol-game-data/assets/v1/champion-icons/99.png'
    const asset = await fetch(`${origin}/api/asset?path=${encodeURIComponent(assetPath)}`)
    expect(asset.status).toBe(200)
    expect(readAsset).toHaveBeenCalledWith(assetPath, expect.any(AbortSignal))
    const invalid = await fetch(`${origin}/api/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'apply',
        target: 'runes',
        championId: 99,
        revision: 1,
        index: -1
      })
    })
    expect(invalid.status).toBe(400)
    const oversized = await fetch(`${origin}/api/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'region', value: 'x'.repeat(17_000) })
    })
    expect(oversized.status).toBe(413)
    expect(execute).not.toHaveBeenCalled()
  })

  it('streams desktop changes and remains accessible after restarting', async () => {
    const { server, origin, onClientCountChange } = await startServer()
    const controller = new AbortController()
    const response = await fetch(`${origin}/api/events`, {
      signal: controller.signal
    })
    const reader = response.body!.getReader()
    expect(new TextDecoder().decode((await reader.read()).value)).toContain('"revision":1')
    server.broadcast({ ...snapshot, revision: 2, connected: true })
    expect(new TextDecoder().decode((await reader.read()).value)).toContain('"revision":2')
    expect(onClientCountChange).toHaveBeenCalledWith(1)
    controller.abort()
    await reader.cancel().catch(() => {})
    await server.stop()
    const restarted = await server.start(Number(new URL(origin).port))
    expect(restarted.addresses[0]).not.toContain('token')
    expect((await fetch(`${origin}/api/state`)).status).toBe(200)
  })

  it('keeps the SSE connection alive when broadcasting snapshots larger than 16KB', async () => {
    const { server, origin } = await startServer()
    const controller = new AbortController()
    const response = await fetch(`${origin}/api/events`, {
      signal: controller.signal
    })
    const reader = response.body!.getReader()
    const decoder = new TextDecoder()

    const readUntil = async (marker: string) => {
      let buffer = ''
      while (!buffer.includes(marker)) {
        const chunk = await reader.read()
        expect(chunk.done).toBe(false)
        buffer += decoder.decode(chunk.value, { stream: true })
      }
      return buffer
    }

    await readUntil('"revision":1')

    const largeChampions = Array.from({ length: 200 }, (_, index) => ({
      id: index + 1,
      name: `Champion ${index + 1}`,
      icon: null,
      rank: index + 1,
      tier: 'T1',
      position: 'middle' as const,
      searchKeywords: ['keyword'.repeat(40), `alias-${index + 1}`, `champion-${index + 1}`]
    }))
    const largeSnapshot: LanMobileSnapshot = {
      ...snapshot,
      revision: 2,
      connected: true,
      view: {
        locale: 'zh-CN',
        source: 'opgg',
        effectiveSource: 'opgg',
        flashPosition: 'd',
        mode: 'ranked',
        position: 'all',
        region: 'kr',
        tier: 'emerald_plus',
        patch: '15.1',
        tab: 'champions',
        championId: null,
        loading: false,
        unavailable: false,
        filters: {
          sources: [],
          modes: [],
          positions: [],
          regions: [],
          tiers: [],
          patches: []
        },
        champions: largeChampions,
        champion: null,
        augments: []
      }
    }
    expect(Buffer.byteLength(JSON.stringify(largeSnapshot))).toBeGreaterThan(64 * 1024)

    server.broadcast(largeSnapshot)
    server.broadcast({ ...largeSnapshot, revision: 3 })
    await readUntil('"revision":3')

    controller.abort()
    await reader.cancel().catch(() => {})
  })
})
