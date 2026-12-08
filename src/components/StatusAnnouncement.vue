<script setup lang="ts">
defineProps<{ message: string }>()
</script>

<template>
  <div class="status-announcement" role="status" aria-atomic="true">{{ message }}</div>
</template>

<style scoped>
.status-announcement {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
