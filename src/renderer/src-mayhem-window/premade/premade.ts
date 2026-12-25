import {
  PREMADE_TEAMS,
  PREMADE_TEAM_COLORS
} from '@renderer-shared/components/ongoing-game-panel/constants'

export interface PremadeIconGroup {
  groupId: string
  championIds: number[]
  color: string
  textColor: string
  borderColor: string
}

export interface PremadeIconTeam {
  teamId: 'TEAM-100' | 'TEAM-200'
  groups: PremadeIconGroup[]
  soloChampionIds: number[]
}

const DEFAULT_COLOR = {
  foregroundColor: '#62efe3',
  color: '#061016',
  borderColor: '#62efe3d0'
}

export function buildPremadeIconTeams(params: {
  teams: Record<string, string[]>
  mergedPremadeTeamMap: Record<string, number>
  championSelections: Record<string, number>
}): PremadeIconTeam[] {
  const { teams, mergedPremadeTeamMap, championSelections } = params

  return (['TEAM-100', 'TEAM-200'] as const).map((teamId) => {
    const grouped = new Map<string, number[]>()
    const soloChampionIds: number[] = []

    for (const puuid of teams[teamId] ?? []) {
      const championId = championSelections[puuid] ?? 0
      if (championId <= 0) {
        continue
      }

      const premadeIndex = mergedPremadeTeamMap[puuid]
      const groupId = premadeIndex ? PREMADE_TEAMS[premadeIndex - 1] : undefined

      if (!groupId) {
        soloChampionIds.push(championId)
        continue
      }

      const list = grouped.get(groupId) ?? []
      list.push(championId)
      grouped.set(groupId, list)
    }

    const groups: PremadeIconGroup[] = []

    for (const [groupId, championIds] of grouped.entries()) {
      if (championIds.length < 2) {
        soloChampionIds.push(...championIds)
        continue
      }

      const palette =
        PREMADE_TEAM_COLORS[groupId as keyof typeof PREMADE_TEAM_COLORS] ?? DEFAULT_COLOR
      groups.push({
        groupId,
        championIds,
        color: palette.foregroundColor,
        textColor: palette.color,
        borderColor: palette.borderColor
      })
    }

    groups.sort(
      (a, b) => b.championIds.length - a.championIds.length || a.groupId.localeCompare(b.groupId)
    )

    return { teamId, groups, soloChampionIds }
  })
}
