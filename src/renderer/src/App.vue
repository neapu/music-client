<script setup lang="ts">
import TitleBar from './components/TitleBar.vue'
import PlayerBar from './components/PlayerBar.vue'
</script>

<template>
  <div class="app-shell">
    <TitleBar />
    <main class="app-content"></main>
    <PlayerBar />
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  background-color: var(--color-bg);
  color: var(--color-text);
}

.app-content {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
</style>
