import type { ChampDetails } from '@shared/types/league-client/game-data'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { clearArchmageCache, loadArchmagePlan } from './data-source'
import { calculatePairMinHaste, solveArchmagePairs } from './solver'
import type { ArchmageSpellData } from './types'

function makeSpell(
  slot: ArchmageSpellData['slot'],
  name: string,
  cooldowns: number[],
  extra: Partial<ArchmageSpellData> = {}
): ArchmageSpellData {
  return {
    slot,
    name,
    iconPath: `/lol-game-data/assets/${slot}.png`,
    cooldowns,
    maxRank: cooldowns.length,
    ...extra
  }
}

function makeLcuChampion(id: number, name: string, spells: ChampDetails['spells']): ChampDetails {
  return {
    id,
    name,
    alias: name,
    title: name,
    shortBio: '',
    tacticalInfo: { style: 0, difficulty: 0, damageType: '' },
    playstyleInfo: { damage: 0, durability: 0, crowdControl: 0, mobility: 0, utility: 0 },
    squarePortraitPath: '',
    stingerSfxPath: '',
    chooseVoPath: '',
    banVoPath: '',
    roles: [],
    recommendedItemDefaults: [],
    skins: [],
    passive: {
      name: '',
      abilityIconPath: '',
      abilityVideoPath: '',
      abilityVideoImagePath: '',
      description: ''
    },
    spells
  }
}

describe('Archmage solver', () => {
  it('computes 234 haste for equal cooldown spells without floating-point drift', () => {
    expect(calculatePairMinHaste(10, 10).minHaste).toBe(234)
    expect(calculatePairMinHaste(12, 14).minHaste).toBe(289)
    expect(calculatePairMinHaste(10, 100 / 3).minHaste).toBe(1012)
  })

  it('selects W (1-5) + E (5) at 289 haste for Miss Fortune', () => {
    const pairs = solveArchmagePairs([
      makeSpell('Q', '一箭双雕', [7, 6, 5, 4, 3]),
      makeSpell('W', '大步流星', [12, 12, 12, 12, 12]),
      makeSpell('E', '枪林弹雨', [18, 17, 16, 15, 14]),
      makeSpell('R', '弹幕时间', [120, 110, 100])
    ])

    expect(pairs[0]).toMatchObject({
      isBest: true,
      minHaste: 289,
      first: { slot: 'W', rank: 1, rankMax: 5, cooldown: 12 },
      second: { slot: 'E', rank: 5, rankMax: 5, cooldown: 14 }
    })
    expect(pairs[1]).toMatchObject({
      first: { slot: 'Q', rank: 1 },
      second: { slot: 'W', rank: 1, rankMax: 5 },
      minHaste: 472
    })
    expect(pairs[2]).toMatchObject({
      first: { slot: 'Q', rank: 1 },
      second: { slot: 'E', rank: 5 },
      minHaste: 567
    })
  })

  it('handles charged spells and avoids over-leveling past the optimal cooldown match', () => {
    const pairs = solveArchmagePairs([
      makeSpell('Q', '枪火谈判', [4.5, 4.5, 4.5, 4.5, 4.5]),
      makeSpell('W', '坏血病疗法', [22, 20, 18, 16, 14]),
      makeSpell('E', '火药桶', [17, 16, 15, 14, 13], {
        isCharged: true,
        maxAmmo: [3, 3, 4, 4, 5]
      }),
      makeSpell('R', '加农炮幕', [160, 140, 120])
    ])

    expect(pairs[0]).toMatchObject({
      isBest: true,
      minHaste: 234,
      first: { slot: 'W', rank: 4, cooldown: 16 },
      second: { slot: 'E', rank: 2, cooldown: 16, castsPerCycle: 1, isCharged: true }
    })
  })

  it('skips zero-cooldown passive abilities and demotes ultra-short toggle spells', () => {
    const pairs = solveArchmagePairs([
      makeSpell('Q', '致盲吹箭', [7, 7, 7, 7, 7]),
      makeSpell('W', '小莫快跑', [14, 14, 14, 14, 14]),
      makeSpell('E', '毒性射击', [0, 0, 0, 0, 0]),
      makeSpell('R', '种蘑菇', [35, 30, 25], {
        isCharged: true,
        maxAmmo: [3, 4, 5]
      })
    ])

    expect(pairs.some((pair) => pair.first.slot === 'E' || pair.second.slot === 'E')).toBe(false)
    expect(pairs[0]).toMatchObject({
      isBest: true,
      first: { slot: 'W', rank: 1, rankMax: 5 },
      second: { slot: 'R', rank: 3, isCharged: true },
      minHaste: 496
    })
  })
})

describe('Archmage real-time loader and cache', () => {
  beforeEach(() => {
    clearArchmageCache()
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    clearArchmageCache()
  })

  it('queries LCU first, caches subsequent reads, and supports forced refresh', async () => {
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        version: '16.23',
        hero: { heroId: '21', name: '赏金猎人' },
        spells: [
          { spellKey: 'q', name: '一箭双雕', cooldownburn: '7/6/5/4/3' },
          { spellKey: 'w', name: '大步流星', cooldownburn: '12/12/12/12/12' },
          { spellKey: 'e', name: '枪林弹雨', cooldownburn: '18/17/16/15/14' },
          { spellKey: 'r', name: '弹幕时间', cooldownburn: '120/110/100' }
        ]
      })
    } as Response)

    const getLcuChampDetails = vi.fn(async () =>
      makeLcuChampion(21, '赏金猎人', [
        {
          spellKey: 'q',
          name: '一箭双雕',
          abilityIconPath: '/lol-game-data/assets/q.png',
          cooldownCoefficients: [7, 6, 5, 4, 3, 3],
          ammo: { ammoRechargeTime: [0, 0, 0, 0, 0, 0], maxAmmo: [0, 0, 0, 0, 0, 0] }
        },
        {
          spellKey: 'w',
          name: '大步流星',
          abilityIconPath: '/lol-game-data/assets/w.png',
          cooldownCoefficients: [12, 12, 12, 12, 12, 12],
          ammo: { ammoRechargeTime: [0, 0, 0, 0, 0, 0], maxAmmo: [0, 0, 0, 0, 0, 0] }
        },
        {
          spellKey: 'e',
          name: '枪林弹雨',
          abilityIconPath: '/lol-game-data/assets/e.png',
          cooldownCoefficients: [18, 17, 16, 15, 14, 13],
          ammo: { ammoRechargeTime: [0, 0, 0, 0, 0, 0], maxAmmo: [0, 0, 0, 0, 0, 0] }
        },
        {
          spellKey: 'r',
          name: '弹幕时间',
          abilityIconPath: '/lol-game-data/assets/r.png',
          cooldownCoefficients: [120, 110, 100, 90, 80, 70],
          ammo: { ammoRechargeTime: [0, 0, 0, 0, 0, 0], maxAmmo: [0, 0, 0, 0, 0, 0] }
        }
      ] as ChampDetails['spells'])
    )

    const live = await loadArchmagePlan({
      championId: 21,
      locale: 'zh-CN',
      getLcuChampDetails
    })
    expect(live.source).toBe('lcu')
    expect(live.fromCache).toBe(false)
    expect(live.patch).toBe('16.23')
    expect(live.best?.minHaste).toBe(289)
    expect(getLcuChampDetails).toHaveBeenCalledTimes(1)

    const cached = await loadArchmagePlan({
      championId: 21,
      locale: 'zh-CN',
      getLcuChampDetails
    })
    expect(cached.fromCache).toBe(true)
    expect(getLcuChampDetails).toHaveBeenCalledTimes(1)

    const refreshed = await loadArchmagePlan({
      championId: 21,
      locale: 'zh-CN',
      force: true,
      getLcuChampDetails
    })
    expect(refreshed.fromCache).toBe(false)
    expect(getLcuChampDetails).toHaveBeenCalledTimes(2)
  })
})
