import type { AkariRelease } from '@shared/shards/akari-api'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { AkariApiMainContext } from './context'
import {
  AkariApiReleaseLoader,
  type GitHubReleaseItem,
  selectLatestGitHubRelease
} from './release-loader'
import { AkariApiState } from './state'

const latestRelease: AkariRelease = {
  version: '1.5.0',
  publishedAt: '2026-07-16T06:00:00.000Z',
  description: '更新内容',
  artifacts: [
    {
      platform: 'win32',
      arch: 'x64',
      fileName: 'League Akari-1.5.0-win.7z',
      size: 2048,
      contentType: 'application/x-7z-compressed',
      sha256: null,
      downloadUrl: 'https://akari-static.yuru-yuri.com/League%20Akari-1.5.0-win.7z'
    }
  ]
}

function createContext(getLatestRelease = vi.fn().mockResolvedValue({ data: latestRelease })) {
  return {
    api: { getLatestRelease },
    appCommon: { settings: { locale: 'zh-CN' } },
    logger: { info: vi.fn(), warn: vi.fn() },
    state: new AkariApiState()
  } as unknown as AkariApiMainContext
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Akari API release loader', () => {
  it('does not filter artifacts at the Akari API boundary', async () => {
    const unsupportedRelease: AkariRelease = {
      ...latestRelease,
      artifacts: [
        {
          ...latestRelease.artifacts[0],
          contentType: 'application/octet-stream',
          fileName: 'League Akari-1.5.0-win.zip'
        }
      ]
    }
    const context = createContext(vi.fn().mockResolvedValue({ data: unsupportedRelease }))
    const loader = new AkariApiReleaseLoader(context)

    await loader.updateLatestRelease('zh-CN')

    expect(context.state.latestRelease).toEqual(unsupportedRelease)
  })

  it('shares an in-flight request without changing its data', async () => {
    const getLatestRelease = vi.fn().mockResolvedValue({ data: latestRelease })
    const context = createContext(getLatestRelease)
    const loader = new AkariApiReleaseLoader(context)

    const firstUpdate = loader.updateLatestRelease('zh-CN')
    const secondUpdate = loader.updateLatestRelease('zh-CN')

    await expect(firstUpdate).resolves.toEqual(latestRelease)
    await expect(secondUpdate).resolves.toEqual(latestRelease)
    expect(getLatestRelease).toHaveBeenCalledTimes(1)
  })

  it('tracks whether the latest release is being updated', async () => {
    let resolveRequest!: (value: { data: AkariRelease }) => void
    const getLatestRelease = vi.fn().mockReturnValue(
      new Promise<{ data: AkariRelease }>((resolve) => {
        resolveRequest = resolve
      })
    )
    const context = createContext(getLatestRelease)
    const loader = new AkariApiReleaseLoader(context)

    const update = loader.updateLatestRelease('zh-CN')

    expect(context.state.isUpdatingLatestRelease).toBe(true)
    resolveRequest({ data: latestRelease })
    await update
    expect(context.state.isUpdatingLatestRelease).toBe(false)
  })

  it('does not fall back to the legacy endpoint when the request fails', async () => {
    const context = createContext(vi.fn().mockRejectedValue(new Error('request failed')))
    const loader = new AkariApiReleaseLoader(context)

    await expect(loader.updateLatestRelease('zh-CN')).rejects.toThrow('request failed')

    expect(context.state.latestRelease).toBeNull()
    expect(context.logger.warn).toHaveBeenCalled()
  })

  it('fetches from GitHub Releases API when githubHttp is provided', async () => {
    const githubReleases: GitHubReleaseItem[] = [
      {
        tag_name: 'v1.6.0',
        name: 'League Akari v1.6.0',
        body: 'Release notes',
        published_at: '2026-12-20T00:00:00Z',
        prerelease: false,
        draft: false,
        assets: [
          {
            name: 'league-akari-win-x64.7z',
            size: 1024,
            content_type: 'application/x-7z-compressed',
            browser_download_url:
              'https://github.com/larva2333/LeagueAkari/releases/download/v1.6.0/league-akari-win-x64.7z',
            digest: 'sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
          }
        ]
      }
    ]
    const githubGet = vi.fn().mockResolvedValue({ data: githubReleases })
    const context = createContext()
    context.githubHttp = { get: githubGet } as unknown as AkariApiMainContext['githubHttp']
    context.getAppVersion = () => '1.5.2-beta'

    const loader = new AkariApiReleaseLoader(context)
    const release = await loader.updateLatestRelease('zh-CN')

    expect(githubGet).toHaveBeenCalledWith(
      'https://api.github.com/repos/larva2333/LeagueAkari/releases?per_page=10'
    )
    expect(release.version).toBe('1.6.0')
    expect(release.artifacts[0].sha256).toBe(
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
    )
  })

  it('selects newer dev CI prereleases and deduplicates matching running CI SHA', () => {
    const releases: GitHubReleaseItem[] = [
      {
        tag_name: 'ci-abcdef1234567890',
        name: 'League Akari Dev Prerelease #12 (abcdef1)',
        published_at: '2026-12-20T01:00:00Z',
        prerelease: true,
        assets: [
          {
            name: 'league-akari-win-x64.7z',
            size: 2048,
            browser_download_url: 'https://example.com/ci-12.7z'
          }
        ]
      },
      {
        tag_name: 'v1.5.1',
        name: 'League Akari v1.5.1',
        published_at: '2026-12-01T00:00:00Z',
        prerelease: false,
        assets: [
          {
            name: 'league-akari-win-x64.7z',
            size: 2048,
            browser_download_url: 'https://example.com/v151.7z'
          }
        ]
      }
    ]

    expect(selectLatestGitHubRelease(releases, '1.5.2-beta')?.version).toBe(
      '1.5.2-beta.12.gabcdef1'
    )
    expect(selectLatestGitHubRelease(releases, '1.5.2-beta.gabcdef1234567890')?.version).toBe(
      '1.5.2-beta.gabcdef1234567890'
    )
  })
})
