<template>
  <!-- 五杀：斜体数字 5 -->
  <svg v-if="kind === 'penta'" viewBox="0 0 16 14" class="size-3.5 shrink-0" fill="currentColor">
    <path
      d="M4.2 1.2h9.2l-.6 2.3H6.1l-.6 2.2c.6-.3 1.4-.5 2.3-.5 2.6 0 4.2 1.3 4.2 3.3 0 2.7-2.2 4.5-5.6 4.5-1.9 0-3.4-.5-4.3-1.2l1.2-2c.8.6 1.8.9 2.9.9 1.6 0 2.7-.7 2.7-1.9 0-1-.8-1.6-2.1-1.6-.9 0-1.6.2-2.2.6l-1.9-.6 1.5-6z"
    />
  </svg>

  <!-- 四杀：斜体数字 4 -->
  <svg
    v-else-if="kind === 'quadra'"
    viewBox="0 0 16 14"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path
      d="M8.8 1.2h2.8l-1.7 6.8h1.8l-.6 2.3H9.3l-.6 2.5H6l.6-2.5H1.7l.4-2.1 6.7-7zm-1 6.8l.9-3.5-3.4 3.5h2.5z"
    />
  </svg>

  <!-- 三杀：斜体数字 3 -->
  <svg
    v-else-if="kind === 'triple'"
    viewBox="0 0 16 14"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path
      d="M3.1 3.2c1-1.3 2.7-2 4.8-2 2.8 0 4.5 1.2 4.5 3 0 1.4-.9 2.4-2.4 2.8 1.3.4 2 1.3 2 2.5 0 2.2-2 3.5-5.2 3.5-2 0-3.6-.6-4.5-1.5l1.4-1.9c.7.7 1.7 1.1 2.9 1.1 1.4 0 2.4-.6 2.4-1.5 0-.8-.7-1.3-2.1-1.3H5.5l.5-2h1.2c1.4 0 2.2-.5 2.2-1.3 0-.7-.6-1.1-1.8-1.1-1 0-1.9.4-2.6 1l-1.9-1.3z"
    />
  </svg>

  <!-- 双杀：斜体数字 2 -->
  <svg
    v-else-if="kind === 'double'"
    viewBox="0 0 16 14"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path
      d="M3.1 3.4C4.2 2 6 1.2 8.2 1.2c2.8 0 4.5 1.4 4.5 3.4 0 1.5-.9 2.7-3.1 4.1l-3.4 2.2h5.7l-.6 2.2H2l.5-2 4.9-3.2C8.9 7 9.7 6.1 9.7 5c0-.9-.7-1.5-1.9-1.5-1 0-1.9.5-2.6 1.4l-2.1-1.5z"
    />
  </svg>

  <!-- 击杀最多：交叉双剑 -->
  <svg
    v-else-if="kind === 'kills'"
    viewBox="0 0 16 16"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path d="M1.2 1.2l3.1.4 7.7 7.7-2.7 2.7-7.7-7.7-.4-3.1z" />
    <path d="M8.8 11.9l3.1-3.1 1.4 1.4-3.1 3.1z" />
    <path d="M11.6 12.6l1-1 2.2 2.2-1 1z" />
    <path d="M14.8 1.2l-3.1.4-7.7 7.7 2.7 2.7 7.7-7.7.4-3.1z" />
    <path d="M7.2 11.9L4.1 8.8l-1.4 1.4 3.1 3.1z" />
    <path d="M4.4 12.6l-1-1-2.2 2.2 1 1z" />
  </svg>

  <!-- 单杀：单柄决斗利剑 -->
  <svg
    v-else-if="kind === 'solo'"
    viewBox="0 0 16 16"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path d="M13.6 1.5l-3.4.6L4.5 7.8l3.7 3.7 5.7-5.7.6-3.4-.9-.9z" />
    <path d="M2.2 8.2l5.6 5.6-1.3 1.3-1.8-1.8-2.2 2.2-1.4-1.4 2.2-2.2-1.8-1.8 1.3-1.3z" />
  </svg>

  <!-- 伤害最高：锐利烈焰 -->
  <svg
    v-else-if="kind === 'damage'"
    viewBox="0 0 16 16"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path
      d="M8.9 1.1c.2 1.9-.6 3.3-1.7 4.3-.4.4-.9.8-1.1 1.2-.2-.6-.2-1.4.1-2.1-1.7 1.1-3.4 3.2-3.4 5.7C2.8 13 5.1 15 8 15s5.2-2 5.2-4.8c0-2.5-1.5-4.3-2.3-5.6-.7-1.1-1.4-2.1-2-3.5zm-.8 12.1c-1.3 0-2.3-.9-2.3-2.2 0-1 .6-1.9 1.4-2.6.1.7.5 1.2 1 1.6.4-.5.7-1.1.7-1.8.8.8 1.4 1.8 1.4 2.8 0 1.3-.9 2.2-2.2 2.2z"
    />
  </svg>

  <!-- 承伤最高：尖底盾牌 -->
  <svg
    v-else-if="kind === 'taken'"
    viewBox="0 0 16 16"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path
      d="M8 1.2L2.2 3.4v4.1c0 3.7 2.4 6.5 5.8 7.5 3.4-1 5.8-3.8 5.8-7.5V3.4L8 1.2zm0 2l3.8 1.4v2.9c0 2.6-1.5 4.6-3.8 5.4V3.2z"
    />
  </svg>

  <!-- 护盾最高：十字守护盾 -->
  <svg
    v-else-if="kind === 'shield'"
    viewBox="0 0 16 16"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path
      d="M8 1.2L2.2 3.4v4.1c0 3.7 2.4 6.5 5.8 7.5 3.4-1 5.8-3.8 5.8-7.5V3.4L8 1.2zm3 7.6H9v2H7v-2H5v-2h2v-2h2v2h2v2z"
    />
  </svg>

  <!-- 治疗最高：饱满爱心 -->
  <svg
    v-else-if="kind === 'heal'"
    viewBox="0 0 24 24"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path
      d="M12 20.5c-.3 0-.6-.1-.8-.3C7 16.5 3 13 3 8.8 3 5.8 5.4 3.5 8.2 3.5c1.6 0 3.1.8 3.8 2 .7-1.2 2.2-2 3.8-2 2.8 0 5.2 2.3 5.2 5.3 0 4.2-4 7.7-8.2 11.4-.2.2-.5.3-.8.3z"
    />
  </svg>

  <!-- 拆塔最高：厚实防御塔 -->
  <svg
    v-else-if="kind === 'tower'"
    viewBox="0 0 16 16"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path
      d="M2.2 1.6h2.6v2.2h1.9V1.6h2.6v2.2h1.9V1.6h2.6v4.6l-1.9 1.3v4.7l2 1.5v1.5H2.1v-1.5l2-1.5V7.5L2.2 6.2V1.6zm4.5 6.8v2.9h2.6V8.4H6.7z"
    />
  </svg>

  <!-- 越塔击杀：斜向突入箭锋 + 塔 -->
  <svg
    v-else-if="kind === 'dive'"
    viewBox="0 0 16 16"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path
      d="M1.6 1.6h2.2v1.8h1.5V1.6h2.2v3.6L6 6.3v6.5l1.5 1.1V15H1v-1.1l1.5-1.1V6.3L1.6 5.2V1.6z"
    />
    <path d="M9.6 2.2l5.2 5.2-1.6 1.6-2-2V14H9V7l-1.4 1.4-1.4-1.4 3.4-4.8z" />
  </svg>

  <!-- 塔之子：堡垒守护 -->
  <svg
    v-else-if="kind === 'under'"
    viewBox="0 0 16 16"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path
      d="M2.2 1.6h2.6v2h1.9v-2h2.6v2h1.9v-2h2.6v4.1l-1.8 1.2v1.2L8 5.2 4 8.1V6.9L2.2 5.7V1.6z"
    />
    <path d="M8 7l5 3.6V15h-3.2v-2.7H6.2V15H3v-4.4L8 7z" />
  </svg>

  <!-- 金币最高：圆形金币 ¥ -->
  <svg
    v-else-if="kind === 'gold'"
    viewBox="0 0 16 16"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path
      d="M8 1a7 7 0 100 14A7 7 0 008 1zm2.8 3.6L8.9 7.8h1.5v1.1H8.7v1h1.7V11H8.7v1.5H7.3V11H5.6V9.9h1.7v-1H5.6V7.8h1.5L5.2 4.6h1.6L8 6.9l1.2-2.3h1.6z"
    />
  </svg>

  <!-- 伤转率最高：高效闪电 -->
  <svg
    v-else-if="kind === 'damageGoldEfficiency'"
    viewBox="0 0 16 16"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path d="M9.6 1L2.8 9h4.3l-.7 6L13.2 7H8.9l.7-6z" />
  </svg>

  <!-- 补兵最高：麦穗/收割 -->
  <svg v-else-if="kind === 'cs'" viewBox="0 0 16 16" class="size-3.5 shrink-0" fill="currentColor">
    <path
      d="M8 1.2c1.4 1.2 1.8 2.9 1.2 4.5C10.8 5.2 12.5 5.6 13.7 7c-1.3 1.3-3 1.7-4.5 1.1v1.4c1.4-.5 2.9-.2 4 .9-1.2 1.1-2.8 1.4-4.2.9v3.5H7v-3.5c-1.4.5-3 .2-4.2-.9 1.1-1.1 2.6-1.4 4-.9V8.1C5.3 8.7 3.6 8.3 2.3 7c1.2-1.4 2.9-1.8 4.5-1.3-.6-1.6-.2-3.3 1.2-4.5z"
    />
  </svg>

  <!-- 压刀：双向上箭头 -->
  <svg
    v-else-if="kind === 'csAdvantage'"
    viewBox="0 0 16 16"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path d="M8 2.2l5.6 5.2-1.5 1.5L8 5.1 3.9 8.9 2.4 7.4 8 2.2z" />
    <path d="M8 7.4l5.6 5.2-1.5 1.5L8 10.3l-4.1 3.8-1.5-1.5L8 7.4z" />
  </svg>

  <!-- 参团率最高：精准靶心 -->
  <svg v-else-if="kind === 'kp'" viewBox="0 0 16 16" class="size-3.5 shrink-0" fill="currentColor">
    <path
      d="M8 1.2a6.8 6.8 0 100 13.6A6.8 6.8 0 008 1.2zm0 2a4.8 4.8 0 110 9.6 4.8 4.8 0 010-9.6zm0 2a2.8 2.8 0 100 5.6 2.8 2.8 0 000-5.6zm0 1.6a1.2 1.2 0 110 2.4 1.2 1.2 0 010-2.4z"
    />
  </svg>

  <!-- 好钩：弯钩锚爪 -->
  <svg
    v-else-if="kind === 'knockUp'"
    viewBox="0 0 16 16"
    class="size-3.5 shrink-0"
    fill="currentColor"
  >
    <path
      d="M8 1.2a2.4 2.4 0 100 4.8 2.4 2.4 0 000-4.8zm0 1.4a1 1 0 110 2 1 1 0 010-2zm-1 3h2v4.6a2.3 2.3 0 004.6 0V9.5l-1.5 1-.9-1.2L13.4 7l2.1 2.4-1 1a4.3 4.3 0 01-6.5 3.6 4.3 4.3 0 01-6.5-3.6l-1-1L2.6 7l2.2 2.3-.9 1.2-1.5-1v.7a2.3 2.3 0 004.6 0V5.6z"
    />
  </svg>

  <!-- 控制最久：沙漏 -->
  <svg v-else viewBox="0 0 16 16" class="size-3.5 shrink-0" fill="currentColor">
    <path
      d="M3 1.4h10v1.8h-1v1.4c0 1.5-.9 2.7-2.2 3.4 1.3.7 2.2 1.9 2.2 3.4v1.4h1v1.8H3v-1.8h1v-1.4C4 9.9 4.9 8.7 6.2 8 4.9 7.3 4 6.1 4 4.6V3.2H3V1.4zm3 1.8v1.4c0 1 .9 2 2 2s2-1 2-2V3.2H6zm2 6.2c-1.1 0-2 1-2 2v1.4h4v-1.4c0-1-.9-2-2-2z"
    />
  </svg>
</template>

<script setup lang="ts">
import type { PlayerTagKind } from '../utils/tags'

defineProps<{
  kind: PlayerTagKind
}>()
</script>
