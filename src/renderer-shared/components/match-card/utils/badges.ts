import type { MatchParticipant } from '@shared/data-adapter/match-history/participants'
import type { MatchTeamStats } from '@shared/data-adapter/match-history/teams'

export type MatchBadgeKind = 'mvp' | 'svp'

export type MultiKillTier = 'penta' | 'quadra' | 'triple'

export type AchievementIconKind =
  | 'penta'
  | 'quadra'
  | 'triple'
  | 'damage'
  | 'tank'
  | 'kills'
  | 'assists'
  | 'gold'
  | 'tower'
  | 'heal'

export interface AchievementBadge {
  kind: AchievementIconKind
  label: string
}

function computeParticipantScore(participant: MatchParticipant, team: MatchTeamStats): number {
  const kdaScore =
    (participant.kills * 2 + participant.assists * 1.4) / Math.max(1, participant.deaths * 0.9 + 1)
  const kpScore = participant.killParticipation * 6
  const dmgShare =
    team.totalDamageDealtToChampions > 0
      ? (participant.totalDamageDealtToChampions / team.totalDamageDealtToChampions) * 8
      : 0
  const goldShare =
    team.totalGoldEarned > 0 ? (participant.goldEarned / team.totalGoldEarned) * 4 : 0
  const visionScore = Math.min(participant.visionScore / 15, 2)
  const towerScore = Math.min(participant.totalDamageToTowers / 5000, 1.5)

  return kdaScore + kpScore + dmgShare + goldShare + visionScore + towerScore
}

/**
 * Compute per-participant numeric rating (roughly 4.0–16.0 scale) using the same
 * formula that determines MVP / SVP so the highest score always matches the badge.
 */
export function computeMatchScores(
  participants: MatchParticipant[],
  teamStatMap: Record<string, MatchTeamStats>
): Record<string, number> {
  const scores: Record<string, number> = {}

  for (const participant of participants) {
    if (!participant.puuid) continue
    const team = teamStatMap[participant.teamIdentifier]
    if (!team) continue

    const raw = computeParticipantScore(participant, team)
    // Scale heuristic raw score into a WeGame-like 4.0 - 16.0 display range
    const displayScore = Math.max(3.0, Math.min(16.0, 3.5 + raw * 0.72))
    scores[participant.puuid] = displayScore
  }

  return scores
}

/**
 * Compute per-team MVP (winning team top performer) and SVP (losing team top performer).
 * Uses a local heuristic score based on available LCU/SGP match stats.
 */
export function computeMatchBadges(
  participants: MatchParticipant[],
  teamStatMap: Record<string, MatchTeamStats>
): Record<string, MatchBadgeKind> {
  const badges: Record<string, MatchBadgeKind> = {}
  const byTeam = new Map<string, MatchParticipant[]>()

  for (const participant of participants) {
    if (!participant.puuid) continue
    const list = byTeam.get(participant.teamIdentifier) ?? []
    list.push(participant)
    byTeam.set(participant.teamIdentifier, list)
  }

  for (const [teamIdentifier, members] of byTeam.entries()) {
    const team = teamStatMap[teamIdentifier]
    if (!team || members.length < 2) continue
    if (team.winResult !== 'win' && team.winResult !== 'loss') continue

    let bestParticipant = members[0]
    let bestScore = computeParticipantScore(bestParticipant, team)

    for (let i = 1; i < members.length; i++) {
      const candidate = members[i]
      const score = computeParticipantScore(candidate, team)
      if (score > bestScore) {
        bestScore = score
        bestParticipant = candidate
      }
    }

    if (bestParticipant.puuid) {
      badges[bestParticipant.puuid] = team.winResult === 'win' ? 'mvp' : 'svp'
    }
  }

  return badges
}

/**
 * Highest multi-kill tier at or above triple kill (double kills intentionally excluded).
 */
export function getHighestMultiKill(participant: MatchParticipant): MultiKillTier | null {
  if (participant.pentaKills > 0) return 'penta'
  if (participant.quadraKills > 0) return 'quadra'
  if (participant.tripleKills > 0) return 'triple'
  return null
}

/**
 * Compute WeGame-style compact achievement icons per participant.
 * - Multi-kill: only triple (3), quadra (4), penta (5) — never double.
 * - Match-wide top #1 honors: damage dealt, damage taken, kills, assists, gold, tower damage.
 */
export function computeAchievementBadges(
  participants: MatchParticipant[]
): Record<string, AchievementBadge[]> {
  const result: Record<string, AchievementBadge[]> = {}
  if (participants.length === 0) return result

  const maxDamage = Math.max(0, ...participants.map((p) => p.totalDamageDealtToChampions))
  const maxTaken = Math.max(0, ...participants.map((p) => p.totalDamageTaken))
  const maxKills = Math.max(0, ...participants.map((p) => p.kills))
  const maxAssists = Math.max(0, ...participants.map((p) => p.assists))
  const maxGold = Math.max(0, ...participants.map((p) => p.goldEarned))
  const maxTower = Math.max(0, ...participants.map((p) => p.totalDamageToTowers))
  const maxHeal = Math.max(0, ...participants.map((p) => p.totalHeal))

  for (const p of participants) {
    if (!p.puuid) continue
    const list: AchievementBadge[] = []

    const multiKill = getHighestMultiKill(p)
    if (multiKill === 'penta') {
      list.push({ kind: 'penta', label: '五杀' })
    } else if (multiKill === 'quadra') {
      list.push({ kind: 'quadra', label: '四杀' })
    } else if (multiKill === 'triple') {
      list.push({ kind: 'triple', label: '三杀' })
    }

    if (maxKills > 0 && p.kills === maxKills) {
      list.push({ kind: 'kills', label: `全场最多击杀 (${p.kills})` })
    }
    if (maxDamage > 0 && p.totalDamageDealtToChampions === maxDamage) {
      list.push({
        kind: 'damage',
        label: `全场最高伤害 (${Math.round(p.totalDamageDealtToChampions).toLocaleString()})`
      })
    }
    if (maxGold > 0 && p.goldEarned === maxGold) {
      list.push({
        kind: 'gold',
        label: `全场最高经济 (${Math.round(p.goldEarned).toLocaleString()})`
      })
    }
    if (maxAssists > 0 && p.assists === maxAssists) {
      list.push({ kind: 'assists', label: `全场最多助攻 (${p.assists})` })
    }
    if (maxTaken > 0 && p.totalDamageTaken === maxTaken) {
      list.push({
        kind: 'tank',
        label: `全场最高承伤 (${Math.round(p.totalDamageTaken).toLocaleString()})`
      })
    }
    if (maxTower > 1000 && p.totalDamageToTowers === maxTower) {
      list.push({
        kind: 'tower',
        label: `全场最高推塔 (${Math.round(p.totalDamageToTowers).toLocaleString()})`
      })
    }
    if (maxHeal > 1000 && p.totalHeal === maxHeal) {
      list.push({
        kind: 'heal',
        label: `全场最高治疗 (${Math.round(p.totalHeal).toLocaleString()})`
      })
    }

    result[p.puuid] = list
  }

  return result
}
