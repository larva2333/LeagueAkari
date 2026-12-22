import { describe, expect, it } from 'vitest'

import {
  parseQq101AramChampions,
  parseQq101ClassicLanes,
  parseQq101ClassicTierList,
  parseQq101HexStationAugmentRank,
  parseQq101HexStationHeroAugments,
  parseQq101HexStationHeroFateWeapons,
  parseQq101HexStationHeroShoesCore,
  parseQq101HexStationHeroSummonerSkills,
  parseQq101JungleRoutes,
  parseQq101Matchups,
  parseQq101MayhemAugments,
  parseQq101MayhemChampions,
  parseQq101MayhemDetails,
  parseQq101MayhemPairSynergies,
  parseQq101Runes,
  parseQq101TierList
} from './protocol'

function envelope(payload: object) {
  return {
    code: 0,
    msg: '',
    errMsg: '',
    err_msg: '',
    result: 0,
    message: '',
    data: { _fieldValues: {}, result: JSON.stringify({ dtstatdate: '20261113', ...payload }) }
  }
}

describe('QQ101 protocol adapter', () => {
  it('distinguishes a documented empty result from a failed request', () => {
    expect(
      parseQq101TierList({ ...envelope({}), data: { _fieldValues: {}, result: '' } }, '16.22')
    ).toEqual({
      date: '',
      patch: '16.22',
      champions: []
    })

    expect(() =>
      parseQq101TierList(
        { ...envelope({}), code: 1, msg: 'Unavailable', data: { _fieldValues: {}, result: '' } },
        '16.22'
      )
    ).toThrow('QQ101 1: Unavailable')
  })

  it('keeps win rate separate from signed matchup advantage, including minus one', () => {
    const result = parseQq101Matchups(
      envelope({
        low_op_details: '1_142_43.92_-1',
        high_op_details: '1_901_64.16_6.56281204'
      }),
      103
    )
    expect(result.unfavorable[0]).toMatchObject({
      championId: 142,
      winRate: 0.4392,
      advantage: -0.01
    })
    expect(result.favorable[0]).toMatchObject({ winRate: 0.6416, advantage: 0.06562812 })
  })

  it('keeps separate lanes for the same hero and preserves a one-place rank drop', () => {
    const result = parseQq101TierList(
      envelope({
        dtstatdate: '20260925',
        datadetails:
          '1_112_T1_BOTTOM_54.47_3.69_23.11_115,101,42_0_0_0#1_112_T1_MIDDLE_52.15_9.57_23.19_38,142,69_-1_0_0'
      }),
      '16.19'
    )

    expect(result.champions).toHaveLength(2)
    expect(result.champions.map((row) => [row.championId, row.position])).toEqual([
      [112, 'BOTTOM'],
      [112, 'MIDDLE']
    ])
    expect(result.champions[1]).toMatchObject({ rankChange: -1, winRate: 0.5215 })
  })

  it('reads the current augment field, signed changes and response date without inventing rarity', () => {
    const response = envelope({
      dtstatdate: '20260925',
      augmentlist: '1004_255_0.2774_45_-1_0.5767_20_-1_13,4,41,901,223,81'
    })
    const result = parseQq101MayhemAugments(response)

    expect(result.date).toBe('20260925')
    expect(result.augments).toEqual([
      {
        augmentId: 1004,
        augmentTier: null,
        pickRate: 0.2774,
        pickRank: 45,
        pickRankChange: -1,
        pickRankImprovement: 1,
        winRate: 0.5767,
        winRank: 20,
        winRankChange: -1,
        winRankImprovement: 1,
        bestChampions: [13, 4, 41, 901, 223, 81].map((championId) => ({ championId }))
      }
    ])
  })

  it('parses ARAM ratios and partner stats without treating them as percentages', () => {
    const result = parseQq101AramChampions(
      envelope({
        listcollect:
          '22_1_未变化_0.5487_0.1413_25,0.0539,0.6097,1&11,0.0436,0.6119,2_231.0217_0.6673_0.2096_0.1639'
      }),
      '20260925'
    )

    expect(result.date).toBe('20260925')
    expect(result.champions).toHaveLength(1)
    expect(result.champions[0]).toMatchObject({
      championId: 22,
      rank: 1,
      rankChange: 0,
      winRate: 0.5487,
      pickRate: 0.1413,
      bestPartners: [
        { championId: 25, pickRate: 0.0539, winRate: 0.6097, rank: 1 },
        { championId: 11, pickRate: 0.0436, winRate: 0.6119, rank: 2 }
      ],
      averageDeathTimeSeconds: 231.0217,
      killParticipationRate: 0.6673,
      damageShare: 0.2096,
      damageTakenShare: 0.1639
    })
    expect(result.champions[0]).not.toHaveProperty('lowestRankAugmentIds')
  })

  it('retains Mayhem-specific augment recommendations and rank changes', () => {
    const result = parseQq101MayhemChampions(
      envelope({
        listcollect:
          '157_1_下降1_0.5723_0.1073_17,0.0588,0.6166,1_298.6129_0.6094_0.2049_0.1873_1077,1336,1058'
      }),
      '20260925'
    )

    expect(result.champions[0]).toMatchObject({
      championId: 157,
      rankChange: -1,
      winRate: 0.5723,
      lowestRankAugmentIds: [1077, 1336, 1058]
    })
  })

  it('parses the live ranked record shape into ratios and numeric IDs', () => {
    const result = parseQq101TierList(
      envelope({
        dtstatdate: '20260820',
        datadetails: '1_75_T0_TOP_53.53_6.68_7.15_223,14,897_14_1'
      }),
      '16.16'
    )

    expect(result).toEqual({
      date: '20260820',
      patch: '16.16',
      champions: [
        {
          rank: 1,
          championId: 75,
          rowKey: '75:TOP',
          strengthTier: 'T0',
          position: 'TOP',
          winRate: 0.5353,
          pickRate: 0.0668,
          banRate: 0.0715,
          counterChampionIds: [223, 14, 897],
          rankChange: 14,
          dailyAverageSurge: 1,
          isHot: false
        }
      ]
    })
  })

  it('parses Mayhem pairs without carrying localized champion metadata', () => {
    const result = parseQq101MayhemPairSynergies(
      envelope({
        dtstatdate: '20260820',
        championid_data: '103;64|mage;fighter|0.58|0.1|1'
      })
    )

    expect(result).toEqual({
      date: '20260820',
      synergies: [
        {
          champions: [{ championId: 103 }, { championId: 64 }],
          winRate: 0.58,
          pickRate: 0.1,
          rank: 1
        }
      ]
    })
  })

  it('parses classic rankings and maps Jade IDs back to regular champion IDs', () => {
    const result = parseQq101ClassicTierList(
      envelope({
        dtstatdate: '20260823',
        tierscore_top_hero_list: '1|60081|52.77|57.98|3.35|T0|-1'
      }),
      'bottom'
    )

    expect(result).toEqual({
      date: '20260823',
      champions: [
        {
          rank: 1,
          championId: 81,
          classicChampionId: 60081,
          strengthTier: 'T0',
          position: 'BOTTOM',
          winRate: 0.5277,
          pickRate: 0.5798,
          banRate: 0.0335,
          counterChampionIds: [],
          rankChange: -1
        }
      ]
    })
  })

  it('sorts rune pages and resolves catalog keystones outside numeric style ranges', () => {
    const result = parseQq101Runes(
      envelope({
        rune_top_details:
          '10_9923_ws_9923,8139,8140,8106,8210,8226,5008,5008,5001_1.08_54.34_219#2_8992_zj_8992,8226,8210,8237,8106,8139,5005,5008,5001_5.61_49.74_1134'
      }),
      103
    )
    expect(
      result.pages.map((page) => [page.rank, page.primaryStyleId, page.secondaryStyleId])
    ).toEqual([
      [2, 8200, 8100],
      [10, 8100, 8200]
    ])
  })

  it('preserves classic source identity and jungle route ordering', () => {
    expect(
      parseQq101ClassicLanes(envelope({ hero_lane_list: '60117_support;jungle' })).champions
    ).toEqual([{ classicChampionId: 60117, positions: ['support', 'jungle'] }])
    const routes = parseQq101JungleRoutes(
      envelope({
        data_details: '255*100:[10_BLUEGOLEM,GROMP_10_1.5_50#2_RAPTOR,REDLIZARD_20_3_60]'
      }),
      64
    )
    expect(routes.groups[0]).toMatchObject({ startingCamp: null, teamId: 100 })
    expect(routes.groups[0].routes.map((route) => [route.rank, route.winRate])).toEqual([
      [2, 0.6],
      [10, 0.5]
    ])
  })

  it('parses hero-specific augment and item units without substituting global statistics', () => {
    const result = parseQq101MayhemDetails(
      envelope({
        dtstatdate: '20260925',
        augment_json_irank: '255:1|103|2132|255|0.1658|S',
        itemone_json: JSON.stringify({ '1': { itemone: '228002', winrate: 5186, showrate: 7750 } }),
        itemout: '1056,2003,2003$0.4$0.52',
        augment_json: '',
        itemshoes: '',
        itemcore_json: '{}',
        skill_json: '{}',
        itemover_rec: '',
        championid_json: ''
      }),
      103
    )!
    expect(result.augments[0]).toMatchObject({
      augmentId: 2132,
      pickRate: 0.1658,
      grade: 'S',
      quality: null
    })
    expect(result.items[0]).toMatchObject({ itemIds: [228002], winRate: 0.5186, pickRate: 0.775 })
    expect(result.starting[0].itemIds).toEqual([1056, 2003, 2003])
  })
})

describe('QQ101 protocol sentinel values', () => {
  it('retains the live 2026-10-07 KogMaw row with NC statistics as an explicit no-comparison value', () => {
    const result = parseQq101TierList(
      envelope({
        dtstatdate: '20261006',
        datadetails: '25_96_T3_BOTTOM_52.16_0.57_0.08_29,51,895_NC_NC_0',
        unused: { secret: 'must not escape' }
      }),
      '16.19'
    )
    expect(result.champions[0]).toMatchObject({
      championId: 96,
      position: 'BOTTOM',
      winRate: 0.5216,
      rankChange: null,
      dailyAverageSurge: null
    })
    expect(result).not.toHaveProperty('unused')
  })

  it('parses hex_station augment ranks and hero augments without confusing sample count for pickRate', () => {
    const global = parseQq101HexStationAugmentRank(
      envelope({
        dtstatdate: '20261220',
        datadetails: [
          '1_1134_3_8.22_57.9_8.39_1.47_7939011_31',
          '2_1095_3_6.51_58.26_6.89_0.19_1042212_21',
          '3_3173_-1_4.42_55.82_6.04_0.09_508151_166',
          '15_0_-1_2.91_53.36_3.33_1.53_8267548_173'
        ].join('#')
      })
    )
    expect(global.augments.map((row) => row.augmentId)).toEqual([1134, 1095, 3173])
    expect(global.augments[0]).toMatchObject({
      augmentId: 1134,
      augmentTier: 3,
      winRate: 0.579,
      pickRate: 0.0147,
      winRank: 2,
      pickRank: 1
    })
    expect(global.augments[1]).toMatchObject({
      augmentId: 1095,
      winRank: 1,
      pickRank: 2
    })
    expect(global.augments[2]).toMatchObject({
      augmentId: 3173,
      augmentTier: null
    })

    const hero = parseQq101HexStationHeroAugments(
      envelope({
        dtstatdate: '20261220',
        data_details: [
          '1_3048_3_1_327268_71.8_12.95_12.8_13.11_S',
          '2_0_-1_1_102641_62.48_3.63_3.34_3.93_S',
          '3_3078_2_1_1351758_66.66_7.82_7.74_7.9_S'
        ].join('#')
      }),
      157
    )
    expect(hero).toEqual([
      {
        rank: 1,
        championId: 157,
        augmentId: 3048,
        quality: 'kPrismatic',
        pickRate: null,
        winRate: 0.718,
        sample: 327268,
        lift: 12.95,
        reliable: 12.8,
        upper: 13.11,
        grade: 'S'
      },
      {
        rank: 2,
        championId: 157,
        augmentId: 3078,
        quality: 'kGold',
        pickRate: null,
        winRate: 0.6666,
        sample: 1351758,
        lift: 7.82,
        reliable: 7.74,
        upper: 7.9,
        grade: 'S'
      }
    ])
  })

  it('filters hex_station shoes/core, fate weapons, and summoner spells by 101 thresholds', () => {
    const shoesCore = parseQq101HexStationHeroShoesCore(
      envelope({
        dtstatdate: '20261220',
        shoes_details: [
          '3006_1_58.45_-0.44_49.24_3095301',
          '3008_3_62.06_3.16_8.45_530854',
          '3009_5_60.21_1.31_0.16_9901'
        ].join('#'),
        triple_details: [
          '3032,6333,123430_1_65.69_6.8_10.75_675645',
          '3153,6333,123430_2_62.86_3.96_6.52_410133'
        ].join('#')
      })
    )
    expect(shoesCore.boots.map((row) => [row.rank, row.itemIds[0]])).toEqual([
      [1, 3008],
      [2, 3006]
    ])
    expect(shoesCore.core.map((row) => row.itemIds)).toEqual([
      [3032, 6333, 123430],
      [3153, 6333, 123430]
    ])

    const fateWeapons = parseQq101HexStationHeroFateWeapons(
      envelope({
        data_details: [
          '1_3032_91104_56123_61.6_18.42',
          '2_3153_186386_114012_61.17_37.69',
          '5_3302_1464_868_59.29_0.3'
        ].join('#')
      })
    )
    expect(fateWeapons.map((row) => row.itemIds[0])).toEqual([3153, 3032])

    const spells = parseQq101HexStationHeroSummonerSkills(
      envelope({
        datadetails: [
          '1,21_1_83.33_24.44_0.0_6',
          '4,32_6_59.08_0.19_93.13_5854345',
          '4,14_9_56.2_-2.69_4.12_258000'
        ].join('#')
      })
    )
    expect(spells.map((row) => [row.rank, row.summonerSpellIds])).toEqual([
      [1, [4, 32]],
      [2, [4, 14]]
    ])
  })
})
