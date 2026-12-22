import { PREMADE_TEAMS, PREMADE_TEAM_COLORS } from '@renderer-shared/components/ongoing-game-panel/constants'
import type { toParticipants } from '@shared/data-adapter/match-history/participants'
import type { toTeams } from '@shared/data-adapter/match-history/teams'

import type { MatchCardPremadeInfo } from '../types'

export interface MatchCardPremadeBadge {
  label: string
  size: number
  source: 'official' | 'inferred'
  backgroundColor: string
  textColor: string
  borderColor: string
}

const DEFAULT_PREMADE_COLOR = {
  foregroundColor: '#64748b',
  color: '#fff',
  borderColor: '#64748bd0'
}

export function buildMatchCardPremadeBadgeMap(
  premadeInfo: MatchCardPremadeInfo | null | undefined,
  participants: ReturnType<typeof toParticipants>,
  teams: ReturnType<typeof toTeams>
): Record<string, MatchCardPremadeBadge> {
  if (!premadeInfo || !premadeInfo.groups.length) {
    return {}
  }

  const teamByPuuid = new Map<string, string>()
  for (const participant of participants) {
    if (participant.puuid) {
      teamByPuuid.set(participant.puuid, participant.teamIdentifier)
    }
  }

  const teamOrder = new Map<string, number>()
  teams.teamStatsArr.forEach((team, index) => {
    teamOrder.set(team.teamIdentifier, index)
  })

  const validGroups = premadeInfo.groups
    .map((group) => {
      const uniquePuuids = Array.from(new Set(group.filter((puuid) => teamByPuuid.has(puuid))))
      if (uniquePuuids.length < 2) {
        return null
      }

      const teamIdentifier = teamByPuuid.get(uniquePuuids[0])
      if (!teamIdentifier) {
        return null
      }

      const sameTeam = uniquePuuids.every((puuid) => teamByPuuid.get(puuid) === teamIdentifier)
      if (!sameTeam) {
        return null
      }

      return {
        teamIdentifier,
        puuids: uniquePuuids
      }
    })
    .filter((group): group is { teamIdentifier: string; puuids: string[] } => group !== null)
    .toSorted((a, b) => {
      const orderA = teamOrder.get(a.teamIdentifier) ?? Number.MAX_SAFE_INTEGER
      const orderB = teamOrder.get(b.teamIdentifier) ?? Number.MAX_SAFE_INTEGER
      if (orderA !== orderB) {
        return orderA - orderB
      }

      return b.puuids.length - a.puuids.length
    })

  const badgeMap: Record<string, MatchCardPremadeBadge> = {}

  validGroups.forEach((group, index) => {
    const label = PREMADE_TEAMS[index] ?? String(index + 1)
    const palette =
      PREMADE_TEAM_COLORS[label as keyof typeof PREMADE_TEAM_COLORS] ?? DEFAULT_PREMADE_COLOR

    const badge: MatchCardPremadeBadge = {
      label,
      size: group.puuids.length,
      source: premadeInfo.source,
      backgroundColor: palette.foregroundColor,
      textColor: palette.color,
      borderColor: palette.borderColor
    }

    for (const puuid of group.puuids) {
      badgeMap[puuid] = badge
    }
  })

  return badgeMap
}
