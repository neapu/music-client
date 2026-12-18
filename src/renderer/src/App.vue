<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import TitleBar from './components/TitleBar.vue'
import Sidebar from './components/Sidebar.vue'
import PlayerBar from './components/PlayerBar.vue'
import ToastHost from './components/ToastHost.vue'
import CloseConfirmDialog from './components/CloseConfirmDialog.vue'
import { useSettings } from './composables/useSettings'

const { settings, backgroundUrl, initSettings } = useSettings()
const isCloseDialogOpen = ref(false)
let unsubscribeClose: (() => void) | undefined

onMounted(() => {
  void initSettings()
  unsubscribeClose = window.api.window.onCloseRequested(() => {
    isCloseDialogOpen.value = true
  })
})

onUnmounted(() => {
  unsubscribeClose?.()
})
</script>

<template>
  <div class="app-shell">
    <div
      v-if="backgroundUrl"
      class="app-bg-layer"
      :style="{
        backgroundImage: `url('${backgroundUrl}')`,
        filter: `blur(${settings.backgroundBlur}px)`,
        opacity: settings.backgroundOpacity / 100
      }"
      aria-hidden="true"
    />
    <TitleBar class="app-chrome" />
    <div class="app-body">
      <Sidebar class="app-chrome" />
      <main class="app-content">
        <RouterView />
      </main>
    </div>
    <PlayerBar class="app-chrome" />
    <ToastHost />
    <CloseConfirmDialog v-model:open="isCloseDialogOpen" />
  </div>
</template>

<style scoped>
.app-shell {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  background-color: var(--color-bg);
  color: var(--color-text);
  overflow: hidden;
}

.app-bg-layer {
  position: absolute;
  inset: -48px;
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  pointer-events: none;
  z-index: 0;
  transition:
    opacity 0.2s ease,
    filter 0.2s ease;
}

.app-chrome {
  position: relative;
  z-index: 1;
}

.app-body {
  position: relative;
  z-index: 1;
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.app-content {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
}
</style>
