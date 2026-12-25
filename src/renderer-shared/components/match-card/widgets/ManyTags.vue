<template>
  <div class="relative flex items-center gap-2 overflow-hidden py-2 pr-2 pl-0.5" ref="container">
    <div
      v-for="(tag, index) in tags"
      ref="tagsEl"
      :key="index"
      :class="[
        {
          invisible:
            index >
            (tagOverflowInfo.isOverflow
              ? tagOverflowInfo.lastVisibleTagIndex - 1
              : tagOverflowInfo.lastVisibleTagIndex)
        },
        tag.count ? 'mr-0.5' : ''
      ]"
      class="tag-wrap"
      :data-tag-index="index"
    >
      <NPopover :keep-alive-on-hover="false" :delay="100">
        <template #trigger>
          <div class="absolute -inset-0.5 z-10 rounded-md"></div>
        </template>
        <div class="flex flex-col gap-0.5 text-xs">
          <div class="font-semibold">{{ tag.label }}</div>
          <component v-if="tag.content" :is="renderChild(tag.content)" />
        </div>
      </NPopover>
      <div
        class="tag-chip"
        :class="[
          tag.color,
          tag.textColor,
          { 'shadow-[0_0_6px_rgba(250,204,21,0.35)] ring-[1.5px] ring-yellow-300/90': tag.isBest }
        ]"
      >
        <PlayerTagIcon :kind="tag.kind" />
      </div>
      <span v-if="tag.count" class="count-corner">
        {{ tag.count }}
      </span>
    </div>
    <NPopover v-if="tagOverflowInfo.isOverflow" :delay="100">
      <template #trigger>
        <div
          class="bg-la-tint/10 hover:bg-la-tint/20 absolute inline-flex h-5.5 shrink-0 items-center rounded-md px-1.5 text-[11px] leading-none font-medium transition-colors"
          :style="{ left: tagOverflowInfo.lastVisibleTagOffsetLeft + 'px' }"
        >
          +{{ Math.min(tags.length - tagOverflowInfo.lastVisibleTagIndex, 99) }}
        </div>
      </template>
      <div class="flex flex-wrap items-center gap-2 p-1">
        <div
          v-for="(tag, idx) in tags.slice(tagOverflowInfo.lastVisibleTagIndex)"
          :key="tagOverflowInfo.lastVisibleTagIndex + idx"
          class="tag-wrap"
        >
          <NPopover :keep-alive-on-hover="false" :delay="100">
            <template #trigger>
              <div class="absolute -inset-0.5 z-10 rounded-md"></div>
            </template>
            <div class="flex flex-col gap-0.5 text-xs">
              <div class="font-semibold">{{ tag.label }}</div>
              <component v-if="tag.content" :is="renderChild(tag.content)" />
            </div>
          </NPopover>
          <div
            class="tag-chip"
            :class="[
              tag.color,
              tag.textColor,
              {
                'shadow-[0_0_6px_rgba(250,204,21,0.35)] ring-[1.5px] ring-yellow-300/90': tag.isBest
              }
            ]"
          >
            <PlayerTagIcon :kind="tag.kind" />
          </div>
          <span v-if="tag.count" class="count-corner">
            {{ tag.count }}
          </span>
        </div>
      </div>
    </NPopover>
  </div>
</template>

<script lang="tsx" setup>
import { useResizeObserver } from '@vueuse/core'
import { NPopover } from 'naive-ui'
import { VNodeChild, shallowRef, useTemplateRef } from 'vue'

import { usePlayerTags } from '../utils/tags'
import PlayerTagIcon from './PlayerTagIcon.vue'

const renderChild = (node: string | (() => VNodeChild)) => {
  if (typeof node === 'string') {
    return () => <span class="text-xs opacity-85">{node}</span>
  }

  return node
}

const containerEl = useTemplateRef('container')
const tagsEl = useTemplateRef('tagsEl')

const tags = usePlayerTags()

const RESERVED_WIDTH = 34 // for +xx pill

const updateOverflowTagInfo = () => {
  if (!containerEl.value || !tagsEl.value || tagsEl.value.length === 0) {
    return {
      isOverflow: false,
      lastVisibleTagIndex: -1,
      lastVisibleTagOffsetLeft: 0
    }
  }

  const container = containerEl.value
  const els = tagsEl.value

  const lastEl = els[els.length - 1]

  const isOverflow = lastEl.offsetLeft + lastEl.offsetWidth + 4 > container.offsetWidth

  if (!isOverflow) {
    return {
      isOverflow: false,
      lastVisibleTagIndex: els.length - 1,
      lastVisibleTagOffsetLeft: els[els.length - 1].offsetLeft
    }
  }

  let firstHiddenIndex = els.length - 1
  for (let i = 0; i < els.length; i++) {
    const leftRel = els[i].offsetLeft + els[i].offsetWidth

    if (leftRel + RESERVED_WIDTH > container.offsetWidth) {
      firstHiddenIndex = i
      break
    }
  }

  return {
    isOverflow: true,
    lastVisibleTagIndex: firstHiddenIndex,
    lastVisibleTagOffsetLeft: els[firstHiddenIndex].offsetLeft
  }
}

const tagOverflowInfo = shallowRef({
  isOverflow: false,
  lastVisibleTagIndex: -1,
  lastVisibleTagOffsetLeft: 0
})

const recalcOverflow = () => {
  tagOverflowInfo.value = updateOverflowTagInfo()
}

useResizeObserver(() => [containerEl.value, ...(tagsEl.value || [])], recalcOverflow)
</script>

<style scoped>
@reference '@renderer-shared/assets/css/tailwind.css';

@layer components {
  .tag-wrap {
    @apply relative inline-flex shrink-0 items-center justify-center;
  }

  .tag-chip {
    @apply inline-flex size-5.5 items-center justify-center rounded-md leading-none;
  }

  .count-corner {
    @apply pointer-events-none absolute -right-1.5 -bottom-1.5 box-border inline-flex h-3 min-w-3 items-center justify-center rounded-full border border-solid border-white/25 bg-zinc-900/95 px-0.5 text-[8px] leading-none font-bold text-zinc-50 [font-variant-numeric:tabular-nums];
  }
}
</style>
