import { describe, expect, it } from 'vitest'

import { buildPremadeIconTeams } from './premade'

describe('Mayhem top premade icon bar', () => {
  it('groups premade champion icons and keeps solo/singleton champions visible', () => {
    const teams = buildPremadeIconTeams({
      teams: {
        'TEAM-100': ['a1', 'a2', 'a3', 's1', 's2'],
        'TEAM-200': ['b1', 'b2', 'c1', 's3', 's4']
      },
      mergedPremadeTeamMap: {
        a1: 1,
        a2: 1,
        a3: 1,
        s1: 4,
        b1: 2,
        b2: 2,
        c1: 3
      },
      championSelections: {
        a1: 21,
        a2: 17,
        a3: 22,
        s1: 99,
        s2: 100,
        b1: 81,
        b2: 26,
        c1: 41,
        s3: 55,
        s4: 66
      }
    })

    expect(teams[0].groups).toHaveLength(1)
    expect(teams[0].groups[0]).toMatchObject({ groupId: 'A', championIds: [21, 17, 22] })
    expect(teams[0].soloChampionIds).toEqual([100, 99])

    expect(teams[1].groups).toHaveLength(1)
    expect(teams[1].groups[0]).toMatchObject({ groupId: 'B', championIds: [81, 26] })
    expect(teams[1].soloChampionIds).toEqual([55, 66, 41])
  })
})
