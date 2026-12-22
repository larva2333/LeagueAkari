import { describe, expect, it } from 'vitest'

import { calculateTogetherTimes, inferPremadeTeamsFromMatches } from './team-up-calc'

describe('team-up-calc', () => {
  it('keeps both teams from the same game when deduplicating by gameId and teamId', () => {
    const matches = [
      { id: '1', teamId: 100, players: ['b1', 'b2'] },
      { id: '1', teamId: 200, players: ['r1', 'r2'] },
      { id: '2', teamId: 100, players: ['b1', 'b2'] },
      { id: '2', teamId: 200, players: ['r1', 'r2'] },
      { id: '3', teamId: 100, players: ['b1', 'b2'] },
      { id: '3', teamId: 200, players: ['r1', 'r2'] }
    ]

    const groups = inferPremadeTeamsFromMatches(matches, ['b1', 'b2', 'r1', 'r2'], 3)
    const normalized = groups.map((g) => g.toSorted()).toSorted((a, b) => a[0].localeCompare(b[0]))

    expect(normalized).toEqual([
      ['b1', 'b2'],
      ['r1', 'r2']
    ])
  })

  it('intersects match ids across pairs instead of taking min pairwise count', () => {
    const matches = [
      { id: 'g1', players: ['a', 'b'] },
      { id: 'g2', players: ['a', 'b'] },
      { id: 'g3', players: ['b', 'c'] },
      { id: 'g4', players: ['b', 'c'] },
      { id: 'g5', players: ['a', 'c'] },
      { id: 'g6', players: ['a', 'c'] }
    ]

    const result = calculateTogetherTimes(matches, ['a', 'b', 'c'], 2)
    const trio = result.find((item) => item.players.length === 3)

    expect(trio).toBeUndefined()
  })

  it('detects a true trio that played together in the same matches', () => {
    const matches = [
      { id: 'g1', players: ['a', 'b', 'c'] },
      { id: 'g2', players: ['a', 'b', 'c'] },
      { id: 'g3', players: ['a', 'b', 'c'] }
    ]

    const result = calculateTogetherTimes(matches, ['a', 'b', 'c', 'd'], 3)

    expect(result).toHaveLength(1)
    expect(result[0].players.toSorted()).toEqual(['a', 'b', 'c'])
    expect(result[0].times).toBe(3)
  })
})
