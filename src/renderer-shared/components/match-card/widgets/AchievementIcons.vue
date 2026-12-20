<template>
  <div v-if="badges.length > 0" class="flex items-center gap-1.5">
    <NTooltip v-for="badge in badges" :key="badge.kind" :delay="120">
      <template #trigger>
        <span
          class="inline-flex h-4.5 shrink-0 cursor-default items-center justify-center leading-none"
          :class="getColorClass(badge.kind)"
        >
          <!-- 五杀：斜体金色数字 5 -->
          <svg
            v-if="badge.kind === 'penta'"
            viewBox="0 0 16 14"
            class="h-4.5 w-4.5"
            fill="currentColor"
          >
            <path
              d="M4.2 1.2h9.2l-.6 2.3H6.1l-.6 2.2c.6-.3 1.4-.5 2.3-.5 2.6 0 4.2 1.3 4.2 3.3 0 2.7-2.2 4.5-5.6 4.5-1.9 0-3.4-.5-4.3-1.2l1.2-2c.8.6 1.8.9 2.9.9 1.6 0 2.7-.7 2.7-1.9 0-1-.8-1.6-2.1-1.6-.9 0-1.6.2-2.2.6l-1.9-.6 1.5-6z"
            />
          </svg>

          <!-- 四杀：斜体玫红数字 4 -->
          <svg
            v-else-if="badge.kind === 'quadra'"
            viewBox="0 0 16 14"
            class="h-4.5 w-4.5"
            fill="currentColor"
          >
            <path
              d="M8.8 1.2h2.8l-1.7 6.8h1.8l-.6 2.3H9.3l-.6 2.5H6l.6-2.5H1.7l.4-2.1 6.7-7zm-1 6.8l.9-3.5-3.4 3.5h2.5z"
            />
          </svg>

          <!-- 三杀：斜体银白数字 3 -->
          <svg
            v-else-if="badge.kind === 'triple'"
            viewBox="0 0 16 14"
            class="h-4.5 w-4.5"
            fill="currentColor"
          >
            <path
              d="M3.1 3.2c1-1.3 2.7-2 4.8-2 2.8 0 4.5 1.2 4.5 3 0 1.4-.9 2.4-2.4 2.8 1.3.4 2 1.3 2 2.5 0 2.2-2 3.5-5.2 3.5-2 0-3.6-.6-4.5-1.5l1.4-1.9c.7.7 1.7 1.1 2.9 1.1 1.4 0 2.4-.6 2.4-1.5 0-.8-.7-1.3-2.1-1.3H5.5l.5-2h1.2c1.4 0 2.2-.5 2.2-1.3 0-.7-.6-1.1-1.8-1.1-1 0-1.9.4-2.6 1l-1.9-1.3z"
            />
          </svg>

          <!-- 击杀最多：加粗交叉双剑 -->
          <svg
            v-else-if="badge.kind === 'kills'"
            viewBox="0 0 16 16"
            class="size-4.5"
            fill="currentColor"
          >
            <!-- 左上→右下粗剑 -->
            <path d="M1.2 1.2l3.1.4 7.7 7.7-2.7 2.7-7.7-7.7-.4-3.1z" />
            <path d="M8.8 11.9l3.1-3.1 1.4 1.4-3.1 3.1z" />
            <path d="M11.6 12.6l1-1 2.2 2.2-1 1z" />
            <!-- 右上→左下粗剑 -->
            <path d="M14.8 1.2l-3.1.4-7.7 7.7 2.7 2.7 7.7-7.7.4-3.1z" />
            <path d="M7.2 11.9L4.1 8.8l-1.4 1.4 3.1 3.1z" />
            <path d="M4.4 12.6l-1-1-2.2 2.2 1 1z" />
          </svg>

          <!-- 伤害最高：无框锐利烈焰 -->
          <svg
            v-else-if="badge.kind === 'damage'"
            viewBox="0 0 16 16"
            class="size-4.5"
            fill="currentColor"
          >
            <path
              d="M8.9 1.1c.2 1.9-.6 3.3-1.7 4.3-.4.4-.9.8-1.1 1.2-.2-.6-.2-1.4.1-2.1-1.7 1.1-3.4 3.2-3.4 5.7C2.8 13 5.1 15 8 15s5.2-2 5.2-4.8c0-2.5-1.5-4.3-2.3-5.6-.7-1.1-1.4-2.1-2-3.5zm-.8 12.1c-1.3 0-2.3-.9-2.3-2.2 0-1 .6-1.9 1.4-2.6.1.7.5 1.2 1 1.6.4-.5.7-1.1.7-1.8.8.8 1.4 1.8 1.4 2.8 0 1.3-.9 2.2-2.2 2.2z"
            />
          </svg>

          <!-- 经济最高：无框圆形金币 ¥ -->
          <svg
            v-else-if="badge.kind === 'gold'"
            viewBox="0 0 16 16"
            class="size-4.5"
            fill="currentColor"
          >
            <path
              d="M8 1a7 7 0 100 14A7 7 0 008 1zm2.8 3.6L8.9 7.8h1.5v1.1H8.7v1h1.7V11H8.7v1.5H7.3V11H5.6V9.9h1.7v-1H5.6V7.8h1.5L5.2 4.6h1.6L8 6.9l1.2-2.3h1.6z"
            />
          </svg>

          <!-- 助攻最多：原版 ② 侧拳图标 -->
          <svg
            v-else-if="badge.kind === 'assists'"
            viewBox="0 0 24 24"
            class="size-4.5"
            fill="currentColor"
          >
            <path
              d="M7 10V6.5C7 5.67 7.67 5 8.5 5S10 5.67 10 6.5V10H7zm4 0V5.5C11 4.67 11.67 4 12.5 4S14 4.67 14 5.5V10h-3zm4 0V6.5C15 5.67 15.67 5 16.5 5S18 5.67 18 6.5V10h-3zm4 0V8c0-.83.67-1.5 1.5-1.5S22 7.17 22 8v5.5c0 3.59-2.91 6.5-6.5 6.5H10c-2.76 0-5-2.24-5-5v-2c0-1.1.9-2 2-2h6.5c.83 0 1.5.67 1.5 1.5S14.33 14 13.5 14H8v1h5.5c1.38 0 2.5-1.12 2.5-2.5S14.88 10 13.5 10H19z"
            />
          </svg>

          <!-- 承伤最高：无框尖底盾牌 -->
          <svg
            v-else-if="badge.kind === 'tank'"
            viewBox="0 0 16 16"
            class="size-4.5"
            fill="currentColor"
          >
            <path
              d="M8 1.2L2.2 3.4v4.1c0 3.7 2.4 6.5 5.8 7.5 3.4-1 5.8-3.8 5.8-7.5V3.4L8 1.2zm0 2l3.8 1.4v2.9c0 2.6-1.5 4.6-3.8 5.4V3.2z"
            />
          </svg>

          <!-- 推塔最高：加粗厚实防御塔 -->
          <svg
            v-else-if="badge.kind === 'tower'"
            viewBox="0 0 16 16"
            class="size-4.5"
            fill="currentColor"
          >
            <path
              d="M2.2 1.6h2.6v2.2h1.9V1.6h2.6v2.2h1.9V1.6h2.6v4.6l-1.9 1.3v4.7l2 1.5v1.5H2.1v-1.5l2-1.5V7.5L2.2 6.2V1.6zm4.5 6.8v2.9h2.6V8.4H6.7z"
            />
          </svg>

          <!-- 治疗最高：饱满爱心 -->
          <svg
            v-else-if="badge.kind === 'heal'"
            viewBox="0 0 24 24"
            class="size-4.5"
            fill="currentColor"
          >
            <path
              d="M12 20.5c-.3 0-.6-.1-.8-.3C7 16.5 3 13 3 8.8 3 5.8 5.4 3.5 8.2 3.5c1.6 0 3.1.8 3.8 2 .7-1.2 2.2-2 3.8-2 2.8 0 5.2 2.3 5.2 5.3 0 4.2-4 7.7-8.2 11.4-.2.2-.5.3-.8.3z"
            />
          </svg>
        </span>
      </template>
      {{ badge.label }}
    </NTooltip>
  </div>
</template>

<script setup lang="ts">
import { NTooltip } from 'naive-ui'

import type { AchievementBadge, AchievementIconKind } from '../utils/badges'

const { badges } = defineProps<{
  badges: AchievementBadge[]
}>()

const getColorClass = (kind: AchievementIconKind) => {
  switch (kind) {
    case 'penta':
      return 'text-amber-500 dark:text-amber-400'
    case 'quadra':
      return 'text-rose-500 dark:text-rose-400'
    case 'triple':
      return 'text-slate-600 dark:text-slate-200'
    case 'kills':
      return 'text-rose-500 dark:text-rose-400'
    case 'damage':
      return 'text-orange-500 dark:text-orange-400'
    case 'gold':
      return 'text-amber-500 dark:text-yellow-400'
    case 'assists':
      return 'text-rose-400 dark:text-orange-300'
    case 'tank':
      return 'text-emerald-500 dark:text-emerald-400'
    case 'tower':
      return 'text-sky-500 dark:text-cyan-400'
    case 'heal':
      return 'text-pink-500 dark:text-rose-300'
  }
}
</script>
