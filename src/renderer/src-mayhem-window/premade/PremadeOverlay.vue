<template>
  <aside v-if="hasAnyPlayer" class="premade-bar" aria-hidden="true">
    <div v-for="team in iconTeams" :key="team.teamId" class="team-slot">
      <div
        v-for="group in team.groups"
        :key="group.groupId"
        class="group-capsule"
        :style="{ borderColor: group.color }"
      >
        <ChampionIcon
          v-for="championId in group.championIds"
          :key="championId"
          :champion-id="championId"
          round
          class="champion-icon"
        />
      </div>
      <div v-if="team.soloChampionIds.length" class="solo-list">
        <ChampionIcon
          v-for="championId in team.soloChampionIds"
          :key="championId"
          :champion-id="championId"
          round
          class="champion-icon solo-icon"
        />
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import { useOngoingGameStore } from '@renderer-shared/shards/ongoing-game/store'
import { computed } from 'vue'

import { buildPremadeIconTeams } from './premade'

const ongoingGame = useOngoingGameStore()

const iconTeams = computed(() =>
  buildPremadeIconTeams({
    teams: ongoingGame.teams,
    mergedPremadeTeamMap: ongoingGame.mergedPremadeTeamMap,
    championSelections: ongoingGame.championSelections
  })
)

const hasAnyPlayer = computed(() =>
  iconTeams.value.some((team) => team.groups.length > 0 || team.soloChampionIds.length > 0)
)
</script>

<style scoped>
.premade-bar {
  position: fixed;
  top: 6vh;
  left: 50%;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 16px;
  padding: 7px 14px;
  background: linear-gradient(165deg, #0c202df0, #060c13f5 70%);
  border: 1px solid #518e9a;
  border-top-color: #b2d8c6;
  border-radius: 999px;
  box-shadow: 0 4px 18px #0008;
  pointer-events: none;
  z-index: 20;
}

.team-slot {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.team-slot + .team-slot {
  padding-left: 16px;
  border-left: 1px solid #b8e9ff2e;
}

.group-capsule {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 6px;
  border: 2px solid #518e9a;
  border-radius: 999px;
  background: #0d212cb3;
}

.solo-list {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.champion-icon {
  width: 38px;
  height: 38px;
  flex-shrink: 0;
}

.solo-icon {
  opacity: 0.92;
}
</style>
