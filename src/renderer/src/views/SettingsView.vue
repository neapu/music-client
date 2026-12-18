<template>
  <section class="page-placeholder">
    <h1>设置</h1>
    <p>这里将提供应用外观、音频输出与存储等设置</p>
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
