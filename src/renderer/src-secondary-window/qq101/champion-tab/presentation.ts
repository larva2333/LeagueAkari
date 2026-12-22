import type { AkariResourceProviderValue } from '@renderer-shared/providers/akari-resource'
import type {
  Qq101DetailView,
  Qq101RiftSectionKey,
  Qq101Section
} from '@secondary-window/shards/champion-data/qq101/types'

import { formatCount } from '../format'

export type EntityKind = 'champion' | 'item' | 'perk' | 'spell' | 'augment'

export type DetailCell =
  | { kind: 'text'; text: string }
  | { kind: 'abilities'; values: string[] }
  | { kind: 'position'; value: string }
  | { kind: 'tier'; value: number }
  | { kind: 'entities'; entity: EntityKind; ids: number[] }

export interface DetailTable {
  title: string
  itemBuilds?: boolean
  columns: string[]
  rows: DetailCell[][]
}

export interface DetailPanel {
  key: Qq101RiftSectionKey | 'recommendations'
  state: Qq101Section<unknown>
  tables: DetailTable[]
  chart?: DetailChart
}

export interface DetailChart {
  kind: 'line' | 'bar'
  axis: 'patch' | 'duration'
  points: { label: string; winRate: number | null; rank?: number | null }[]
}

function text(value: string | number | null): DetailCell {
  return {
    kind: 'text',
    text: value === null ? '—' : String(value)
  }
}

function position(value: string): DetailCell {
  return { kind: 'position', value }
}

function tier(value: number): DetailCell {
  return { kind: 'tier', value }
}

function entities(entity: EntityKind, ids: number[]): DetailCell {
  return { kind: 'entities', entity, ids }
}

function percent(value: number | null) {
  return text(value === null ? null : `${(value * 100).toFixed(2)}%`)
}

function ability(values: (number | string)[]): DetailCell {
  return {
    kind: 'abilities',
    values: values.map((v) =>
      typeof v === 'number' ? ({ 1: 'Q', 2: 'W', 3: 'E', 4: 'R' }[v] ?? `#${v}`) : v
    )
  }
}

function table(title: string, columns: string[], rows: DetailCell[][] = []): DetailTable {
  return { title, columns, rows }
}

function rates(row: { pickRate: number | null; winRate: number | null }) {
  return [percent(row.pickRate), percent(row.winRate)]
}

function itemTable(
  title: string,
  rows: { itemIds: number[]; pickRate: number | null; winRate: number | null }[] = []
): DetailTable {
  return {
    title,
    itemBuilds: true,
    columns: ['items', 'pickRate', 'winRate'],
    rows: rows.map((r) => [entities('item', r.itemIds), ...rates(r)])
  }
}

export function detailPanels(
  view: Qq101DetailView,
  quality = 'all',
  resources?: AkariResourceProviderValue
): DetailPanel[] {
  if (view.mode === 'aram_mayhem') {
    const state = view.recommendations
    const data = state.status === 'ready' ? state.data : undefined
    const isCompletedItem = (id: number) => {
      const display = resources?.items.display(id)
      return display ? display.to.length === 0 && display.totalPrice >= 1500 : true
    }
    const completedItems = data?.items
      .filter((row) => row.itemIds.every(isCompletedItem))
      .slice(0, 12)

    return [
      {
        key: 'recommendations',
        state,
        tables: [
          ...(() => {
            const candidates = (data?.augments ?? []).filter(
              (row) =>
                row.augmentId > 0 &&
                row.grade &&
                row.grade !== 'Z' &&
                (row.sample ?? 0) >= 1000 &&
                typeof row.lift === 'number' &&
                typeof row.reliable === 'number' &&
                typeof row.upper === 'number'
            )
            const recommended = candidates
              .filter((row) => row.reliable! > 0 && row.lift! > 0)
              .sort((a, b) => b.reliable! - a.reliable! || b.lift! - a.lift! || b.sample! - a.sample!)
              .slice(0, 5)
            const avoid = candidates
              .filter((row) => row.upper! < 0 && row.lift! < 0)
              .sort((a, b) => a.upper! - b.upper! || a.lift! - b.lift! || b.sample! - a.sample!)
              .slice(0, 5)
            if (recommended.length || avoid.length) {
              const toRows = (rows: typeof recommended) =>
                rows.map((r) => [
                  entities('augment', [r.augmentId]),
                  text(`${r.lift! > 0 ? '+' : ''}${r.lift!.toFixed(2)}%`),
                  percent(r.winRate ?? null)
                ])
              return [
                ...(recommended.length
                  ? [
                      table(
                        'recommendedAugments',
                        ['augment', 'lift', 'winRate'],
                        toRows(recommended)
                      )
                    ]
                  : []),
                ...(avoid.length
                  ? [table('avoidAugments', ['augment', 'lift', 'winRate'], toRows(avoid))]
                  : [])
              ]
            }
            const augmentRows =
              quality === 'all'
                ? data?.augments
                : data?.augmentsByQuality.filter((row) => row.quality === quality)
            const hasWinRate = Boolean(augmentRows?.some((row) => row.winRate != null))
            return [
              table(
                'augments',
                ['augment', 'grade', hasWinRate ? 'winRate' : 'pickRate'],
                augmentRows?.map((r) => [
                  entities('augment', [r.augmentId]),
                  text(r.grade),
                  percent(hasWinRate ? (r.winRate ?? null) : r.pickRate)
                ])
              )
            ]
          })(),
          ...(data?.fateWeapons?.length ? [itemTable('fateWeapons', data.fateWeapons)] : []),
          ...(data?.core.length ? [itemTable('core', data.core)] : []),
          ...(data?.boots.length ? [itemTable('boots', data.boots)] : []),
          ...(completedItems?.length ? [itemTable('items', completedItems)] : []),
          ...(data?.starting.length ? [itemTable('starting', data.starting)] : []),
          ...(data?.builds.length ? [itemTable('builds', data.builds)] : []),
          ...(data?.summonerSpells?.length
            ? [
                table(
                  'summonerSpells',
                  ['spells', 'pickRate', 'winRate'],
                  data.summonerSpells.map((r) => [entities('spell', r.summonerSpellIds), ...rates(r)])
                )
              ]
            : []),
          table(
            'skillOrder',
            ['priority', 'levelOrder', 'pickRate', 'winRate'],
            data?.skillOrders.flatMap((r) =>
              r.plans.length
                ? r.plans.map((p) => [
                    ability(r.abilityCodes),
                    ability(p.abilityCodes),
                    ...rates(p)
                  ])
                : [[ability(r.abilityCodes), ability([]), ...rates(r)]]
            )
          ),
          ...(data?.partners.length
            ? [
                table(
                  'synergies',
                  ['champion', 'pickRate', 'winRate'],
                  data.partners.map((r) => [entities('champion', [r.championId]), ...rates(r)])
                )
              ]
            : [])
        ]
      }
    ]
  }

  const sections = view.sections
  const panels: DetailPanel[] = []

  const add = <T extends { date: string }>(
    key: Qq101RiftSectionKey,
    state: Qq101Section<T>,
    project: (data?: T) => DetailTable[]
  ) => {
    panels.push({
      key,
      state,
      tables: project(state.status === 'ready' ? state.data : undefined)
    })
  }

  const addChart = <T extends { date: string }>(
    key: 'trend' | 'durations',
    state: Qq101Section<T>,
    project: (data: T) => DetailChart
  ) => {
    panels.push({
      key,
      state,
      tables: [],
      chart: state.status === 'ready' ? project(state.data) : undefined
    })
  }

  add('positions', sections.positions, (d) => [
    table(
      'positions',
      ['position', 'share', 'winRate', 'pickRate', 'banRate'],
      d?.positions.map((r) => [
        position(r.position),
        percent(r.share),
        percent(r.winRate),
        percent(r.pickRate),
        percent(r.banRate)
      ])
    )
  ])
  panels.push({ key: 'runes', state: sections.runes, tables: [] })
  add('summonerSpells', sections.summonerSpells, (d) => [
    table(
      'summonerSpells',
      ['spells', 'pickRate', 'winRate'],
      d?.recommendations.map((r) => [entities('spell', r.summonerSpellIds), ...rates(r)])
    )
  ])
  add('skillOrder', sections.skillOrder, (d) => [
    table(
      'skillOrder',
      ['priority', 'levelOrder', 'pickRate', 'winRate'],
      d?.options.map((r) => [ability(r.abilityPriority), ability(r.levelOrder), ...rates(r)])
    )
  ])
  add('build', sections.build, (d) =>
    (['starting', 'boots'] as const).map((key) => itemTable(key, d?.slots[key]))
  )
  add('matchups', sections.matchups, (d) =>
    (['favorable', 'unfavorable'] as const).map((key) =>
      table(
        key,
        ['champion', 'winRate', 'matchupRate'],
        d?.[key].map((r) => [
          entities('champion', [r.championId]),
          percent(r.winRate),
          percent(r.advantage)
        ])
      )
    )
  )
  add('synergies', sections.synergies, (d) => [
    table(
      'synergies',
      ['champion', 'winRate', 'games'],
      d?.synergies.map((r) => [
        entities('champion', [r.championId]),
        percent(r.winRate),
        text(formatCount(r.games))
      ])
    )
  ])
  addChart('trend', sections.trend, (d) => ({
    kind: 'line',
    axis: 'patch',
    points: d.points
      .toSorted((a, b) => a.patch.localeCompare(b.patch, undefined, { numeric: true }))
      .map((r) => ({ label: r.patch, winRate: r.winRate }))
  }))
  add('tierStats', sections.tierStats, (d) => [
    table(
      'tierStats',
      ['tier', 'winRate', 'pickRate', 'banRate'],
      d?.tiers.map((r) => [
        tier(r.tierId),
        percent(r.winRate),
        percent(r.pickRate),
        percent(r.banRate)
      ])
    )
  ])
  addChart('durations', sections.durations, (d) => ({
    kind: 'bar',
    axis: 'duration',
    points: d.durations
      .toSorted((a, b) => a.rangeId - b.rangeId)
      .map((r) => ({ label: r.range, winRate: r.winRate, rank: r.rank }))
  }))
  if (view.position === 'JUNGLE') {
    add('jungle', sections.jungle, () => [])
  }

  return panels
}
