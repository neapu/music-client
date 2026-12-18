<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const playlistId = computed(() => String(route.params.id ?? ''))
</script>

<template>
  <section class="page-placeholder">
    <h1>歌单 #{{ playlistId }}</h1>
    <p>这里将展示该歌单的曲目列表与播放操作</p>
  </section>
</template>

<style scoped>
.page-placeholder {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 28px 32px;
}

.page-placeholder h1 {
  font-size: 22px;
  font-weight: 600;
  color: var(--color-text);
}

.page-placeholder p {
  font-size: 14px;
  color: var(--color-text-muted);
}
</style>
