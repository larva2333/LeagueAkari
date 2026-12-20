import { LEAGUE_AKARI_GITHUB_RELEASES_API } from '@shared/constants/common'
import {
  type AkariApiLanguage,
  type AkariRelease,
  type AkariReleaseArtifact,
  AkariReleaseSchema
} from '@shared/shards/akari-api'
import { gt, valid } from 'semver'

import type { AkariApiMainContext } from './context'

export interface GitHubReleaseAsset {
  name: string
  size: number
  content_type?: string
  browser_download_url: string
  digest?: string | null
}

export interface GitHubReleaseItem {
  tag_name: string
  name?: string | null
  body?: string | null
  draft?: boolean
  prerelease?: boolean
  published_at?: string | null
  created_at?: string | null
  assets?: GitHubReleaseAsset[]
}

function extractSha256(digest?: string | null): string | null {
  if (!digest) {
    return null
  }

  const match = /^sha256:([a-f0-9]{64})$/i.exec(digest.trim())
  return match ? match[1].toLowerCase() : null
}

function mapGitHubAssetToArtifact(asset: GitHubReleaseAsset): AkariReleaseArtifact | null {
  const lowerName = asset.name.toLowerCase()

  if (lowerName.endsWith('.7z') && lowerName.includes('win') && lowerName.includes('x64')) {
    return {
      platform: 'win32',
      arch: 'x64',
      fileName: asset.name,
      size: asset.size,
      contentType: asset.content_type || 'application/x-7z-compressed',
      sha256: extractSha256(asset.digest),
      downloadUrl: asset.browser_download_url
    }
  }

  if (
    (lowerName.endsWith('.dmg') || lowerName.endsWith('.zip')) &&
    lowerName.includes('mac') &&
    lowerName.includes('arm64')
  ) {
    return {
      platform: 'darwin',
      arch: 'arm64',
      fileName: asset.name,
      size: asset.size,
      contentType: asset.content_type || 'application/octet-stream',
      sha256: extractSha256(asset.digest),
      downloadUrl: asset.browser_download_url
    }
  }

  return null
}

function resolveGitHubReleaseVersion(
  release: GitHubReleaseItem,
  currentVersion: string
): string | null {
  const tag = release.tag_name.trim()
  const normalizedTag = tag.replace(/^v/i, '')
  if (valid(normalizedTag)) {
    return normalizedTag
  }

  if (tag.startsWith('ci-')) {
    const sha = tag.slice('ci-'.length).toLowerCase()
    const shortSha = sha.slice(0, 7)

    const bodyMatch = /\bversion\s*:\s*([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?)/i.exec(
      release.body ?? ''
    )
    if (bodyMatch && valid(bodyMatch[1])) {
      return bodyMatch[1]
    }

    const currentShaMatch = /\.g([0-9a-f]{7,40})$/i.exec(currentVersion)
    if (currentShaMatch && sha.startsWith(currentShaMatch[1].toLowerCase())) {
      return currentVersion
    }

    const baseVersion = currentVersion.replace(/\.g[0-9a-f]{7,40}$/i, '')
    const runMatch = /#(\d+)/.exec(release.name ?? '')
    const runPart = runMatch ? runMatch[1] : '0'
    const candidate = baseVersion.includes('-')
      ? `${baseVersion}.${runPart}.g${shortSha}`
      : `${baseVersion}-ci.${runPart}.g${shortSha}`

    if (valid(candidate)) {
      return candidate
    }
  }

  return null
}

export function selectLatestGitHubRelease(
  releases: readonly GitHubReleaseItem[],
  currentVersion: string
): AkariRelease | null {
  const candidates: AkariRelease[] = []

  for (const item of releases) {
    if (item.draft) {
      continue
    }

    const version = resolveGitHubReleaseVersion(item, currentVersion)
    if (!version) {
      continue
    }

    const publishedAt = item.published_at || item.created_at
    if (!publishedAt) {
      continue
    }

    const artifacts = (item.assets ?? [])
      .map(mapGitHubAssetToArtifact)
      .filter((artifact): artifact is AkariReleaseArtifact => artifact !== null)

    if (!artifacts.length) {
      continue
    }

    candidates.push(
      AkariReleaseSchema.parse({
        version,
        publishedAt,
        description: item.body?.trim() || item.name?.trim() || item.tag_name,
        artifacts
      })
    )
  }

  if (!candidates.length) {
    return null
  }

  candidates.sort((a, b) => {
    if (gt(a.version, b.version)) {
      return -1
    }
    if (gt(b.version, a.version)) {
      return 1
    }
    return Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  })

  return candidates[0]
}

export class AkariApiReleaseLoader {
  private _updatePromise: Promise<AkariRelease> | null = null

  constructor(private readonly _context: AkariApiMainContext) {}

  updateLatestRelease(language: AkariApiLanguage) {
    if (this._updatePromise) {
      return this._updatePromise
    }

    this._context.state.setUpdatingLatestRelease(true)

    const updatePromise = this._fetchLatestRelease(language)
      .then((release) => {
        this._context.state.setLatestRelease(release)
        this._context.logger.info('Updated latest release from GitHub', {
          version: release.version
        })
        return release
      })
      .catch((error) => {
        this._context.logger.warn('Update latest release failed', error)
        throw error
      })
      .finally(() => {
        this._context.state.setUpdatingLatestRelease(false)
        if (this._updatePromise === updatePromise) {
          this._updatePromise = null
        }
      })

    this._updatePromise = updatePromise
    return updatePromise
  }

  private async _fetchLatestRelease(_language: AkariApiLanguage): Promise<AkariRelease> {
    if (!this._context.githubHttp) {
      const response = await this._context.api.getLatestRelease(_language)
      return AkariReleaseSchema.parse(response.data)
    }

    const response = await this._context.githubHttp.get<GitHubReleaseItem[]>(
      LEAGUE_AKARI_GITHUB_RELEASES_API
    )
    const currentVersion = this._context.getAppVersion?.() ?? '0.0.0'
    const latest = selectLatestGitHubRelease(response.data, currentVersion)
    if (!latest) {
      throw new Error(`No installable release found at ${LEAGUE_AKARI_GITHUB_RELEASES_API}`)
    }

    return latest
  }
}
