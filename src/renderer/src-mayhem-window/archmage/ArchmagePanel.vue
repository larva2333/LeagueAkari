<template>
  <div class="archmage-panel">
    <header class="archmage-header">
      <div class="archmage-meta">
        <h3>{{ t('title') }}</h3>
        <span v-if="plan" class="archmage-source">
          {{ t(`sources.${plan.source}`) }}
          <template v-if="plan.patch"> · v{{ plan.patch }}</template>
          · {{ t(plan.fromCache ? 'cached' : 'live') }}
        </span>
      </div>
      <button
        type="button"
        class="refresh-btn"
        :disabled="loading"
        :title="t('refresh')"
        @click="emit('refresh')"
      >
        {{ loading ? t('refreshing') : t('refresh') }}
      </button>
    </header>

    <div v-if="loading && !plan" class="muted">{{ t('loading') }}</div>

    <div v-else-if="error && !plan" class="error-box">
      <span>{{ t('error') }}</span>
      <button type="button" class="refresh-btn" @click="emit('refresh')">
        {{ t('retry') }}
      </button>
    </div>

    <div v-else-if="!plan?.best" class="muted">{{ t('empty') }}</div>

    <template v-else>
      <article class="best-card">
        <div class="best-top">
          <span class="badge">{{ t('recommendedPair') }}</span>
          <span class="haste-pill">
            <small>{{ t('requiredHaste') }}</small>
            <strong>{{ plan.best.minHaste }}</strong>
          </span>
        </div>

        <div class="pair-visual">
          <div class="spell-node">
            <div class="spell-icon-wrap">
              <LcuImage :src="plan.best.first.iconPath" class="spell-icon" />
              <span class="slot-badge">{{ plan.best.first.slot }}</span>
            </div>
            <b class="spell-name">{{ plan.best.first.name }}</b>
            <span class="rank-chip">{{ formatRankLabel(plan.best.first) }}</span>
            <small class="spell-cd">
              {{ formatSpellDetail(plan.best.first) }}
            </small>
          </div>

          <span class="loop-symbol" aria-hidden="true">⇄</span>

          <div class="spell-node">
            <div class="spell-icon-wrap">
              <LcuImage :src="plan.best.second.iconPath" class="spell-icon" />
              <span class="slot-badge">{{ plan.best.second.slot }}</span>
            </div>
            <b class="spell-name">{{ plan.best.second.name }}</b>
            <span class="rank-chip">{{ formatRankLabel(plan.best.second) }}</span>
            <small class="spell-cd">
              {{ formatSpellDetail(plan.best.second) }}
            </small>
          </div>
        </div>

        <p class="tip">
          {{
            t('tip', {
              first: plan.best.first.slot,
              second: plan.best.second.slot,
              refund: plan.refundPercent
            })
          }}
        </p>
        <p v-if="plan.best.hasLowCooldownCaveat" class="caveat">{{ t('lowCooldownCaveat') }}</p>
      </article>

      <section v-if="alternatives.length" class="alt-section">
        <div class="alt-labels">
          <span class="grow">{{ t('alternatives') }}</span>
          <span>{{ t('skillRanks') }}</span>
          <span class="haste-col">{{ t('haste') }}</span>
        </div>
        <div
          v-for="pair in alternatives"
          :key="`${pair.first.slot}-${pair.second.slot}`"
          class="alt-row"
        >
          <div class="pair-inline grow">
            <span class="mini-spell">
              <LcuImage :src="pair.first.iconPath" class="mini-icon" />
              <b>{{ pair.first.slot }}</b>
            </span>
            <span class="loop-mini">⇄</span>
            <span class="mini-spell">
              <LcuImage :src="pair.second.iconPath" class="mini-icon" />
              <b>{{ pair.second.slot }}</b>
            </span>
          </div>
          <span class="alt-ranks">
            {{ formatCompactRank(pair.first) }} / {{ formatCompactRank(pair.second) }}
          </span>
          <strong class="haste-col">{{ pair.minHaste }}</strong>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import LcuImage from '@renderer-shared/components/LcuImage.vue'
import { useTranslation } from 'i18next-vue'
import { computed } from 'vue'

import { formatCooldown } from './solver'
import type { ArchmagePlan, ArchmageSpellRecommendation } from './types'

const props = defineProps<{
  plan: ArchmagePlan | null
  loading: boolean
  error: boolean
}>()

const emit = defineEmits<{ refresh: [] }>()

const { t } = useTranslation('renderer', { keyPrefix: 'activity.championBench.archmage' })

const alternatives = computed(() =>
  (props.plan?.pairs ?? []).filter((pair) => !pair.isBest).slice(0, 3)
)

const formatRankLabel = (spell: ArchmageSpellRecommendation) => {
  if (spell.rankMax > spell.rank) {
    return t('rankRange', {
      slot: spell.slot,
      min: spell.rank,
      max: spell.rankMax
    })
  }

  return t('rankSingle', {
    slot: spell.slot,
    rank: spell.rank
  })
}

const formatCompactRank = (spell: ArchmageSpellRecommendation) => {
  if (spell.rankMax > spell.rank) {
    return `${spell.slot}${spell.rank}-${spell.rankMax}`
  }

  return `${spell.slot}${spell.rank}`
}

const formatSpellDetail = (spell: ArchmageSpellRecommendation) => {
  const cd = formatCooldown(spell.cooldown)

  if (spell.isCharged && spell.castsPerCycle > 1) {
    return `${cd} · ${t('castsPerCycle', { count: spell.castsPerCycle })}`
  }

  if (spell.rankMax > spell.rank) {
    return `${cd} · ${t('sameCooldown')}`
  }

  return cd
}
</script>

<style scoped>
.archmage-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.archmage-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.archmage-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

h3 {
  margin: 0;
  color: #8febe7;
  font-size: 13px;
}

.archmage-source {
  color: #a6b9c7;
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.refresh-btn {
  flex-shrink: 0;
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  color: #cbeae6;
  background: #143642cc;
  border: 1px solid #40757e;
  border-radius: 4px;
  padding: 3px 8px;
  cursor: pointer;
}

.refresh-btn:hover:not(:disabled) {
  color: #e6fff7;
  border-color: #62efe3;
  background: #1d4d5eee;
}

.refresh-btn:disabled {
  opacity: 0.6;
  cursor: default;
}

.muted,
.error-box {
  color: #a6b9c7;
  font-size: 11px;
  padding: 12px 0;
}

.error-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.best-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 10px 9px;
  border-radius: 6px;
  border: 1px solid #c6a15c;
  background: linear-gradient(160deg, #1b4152aa, #0b1620cc 65%);
}

.best-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.badge {
  color: #f6d892;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.haste-pill {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 4px;
  background: #f6d8921f;
  border: 1px solid #f6d89259;
}

.haste-pill small {
  color: #d7c99d;
  font-size: 10px;
}

.haste-pill strong {
  color: #f6d892;
  font-size: 17px;
  line-height: 1.1;
}

.pair-visual {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: start;
  gap: 6px;
}

.spell-node {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  min-width: 0;
  text-align: center;
}

.spell-icon-wrap {
  position: relative;
  width: 42px;
  height: 42px;
}

.spell-icon {
  width: 42px;
  height: 42px;
  border-radius: 6px;
  border: 1px solid #62efe388;
  object-fit: cover;
}

.slot-badge {
  position: absolute;
  right: -4px;
  bottom: -4px;
  width: 17px;
  height: 17px;
  line-height: 17px;
  text-align: center;
  font-size: 10px;
  font-weight: 700;
  color: #061016;
  background: #f6d892;
  border-radius: 3px;
}

.spell-name {
  max-width: 100%;
  font-size: 12px;
  color: #f3efdb;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.rank-chip {
  font-size: 11px;
  font-weight: 600;
  color: #8febe7;
}

.spell-cd {
  color: #a6b9c7;
  font-size: 10px;
}

.loop-symbol {
  align-self: center;
  margin-bottom: 24px;
  color: #62efe3;
  font-size: 18px;
  font-weight: 700;
}

.tip,
.caveat {
  margin: 0;
  font-size: 11px;
  line-height: 1.4;
}

.tip {
  color: #b7cad6;
  padding-top: 6px;
  border-top: 1px solid #b8e9ff1f;
}

.caveat {
  color: #f6c978;
}

.alt-section {
  display: flex;
  flex-direction: column;
}

.alt-labels,
.alt-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.alt-labels {
  color: #a6b9c7;
  font-size: 11px;
  padding-bottom: 4px;
  border-bottom: 1px solid #b8e9ff26;
}

.alt-row {
  padding: 6px 0;
  border-bottom: 1px solid #a4b7ce21;
}

.grow {
  flex: 1;
  min-width: 0;
}

.pair-inline {
  display: flex;
  align-items: center;
  gap: 5px;
}

.mini-spell {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.mini-icon {
  width: 22px;
  height: 22px;
  border-radius: 4px;
  border: 1px solid #40757e;
  object-fit: cover;
}

.mini-spell b {
  font-size: 12px;
  color: #f3efdb;
}

.loop-mini {
  color: #62efe3;
  font-size: 12px;
}

.alt-ranks {
  color: #b7cad6;
  font-size: 11px;
  white-space: nowrap;
}

.haste-col {
  width: 48px;
  text-align: right;
  flex-shrink: 0;
}

.alt-row strong {
  color: #f6d892;
  font-size: 13px;
}
</style>
