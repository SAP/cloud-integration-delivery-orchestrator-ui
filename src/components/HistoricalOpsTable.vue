<script setup lang="ts">
import { computed } from 'vue'
import '@ui5/webcomponents/dist/MessageStrip.js'
import '@ui5/webcomponents/dist/Table.js'
import '@ui5/webcomponents/dist/TableHeaderRow.js'
import '@ui5/webcomponents/dist/TableHeaderCell.js'
import '@ui5/webcomponents/dist/TableRow.js'
import '@ui5/webcomponents/dist/TableCell.js'
import '@ui5/webcomponents/dist/Tag.js'
import type { ArtifactTenantOperation, CpiTenant } from '@/service/model'

const props = defineProps<{
  operations: ArtifactTenantOperation[]
  cpiTenants: CpiTenant[]
  sourceTenantId?: number
}>()

const tenantNames = computed<Record<number, string>>(() => {
  const map: Record<number, string> = {}
  for (const t of props.cpiTenants) {
    map[t.ID] = t.Name
  }
  return map
})

const sortedOps = computed(() => {
  return [...props.operations].sort((a, b) => {
    const aSrc = a.TenantID === props.sourceTenantId ? 0 : 1
    const bSrc = b.TenantID === props.sourceTenantId ? 0 : 1
    if (aSrc !== bSrc) return aSrc - bSrc
    const tCmp = tenantName(a).localeCompare(tenantName(b))
    if (tCmp !== 0) return tCmp
    return (a.ArtifactName || a.ArtifactTechID).localeCompare(b.ArtifactName || b.ArtifactTechID)
  })
})

function tenantName(op: ArtifactTenantOperation): string {
  return op.Tenant?.Name || tenantNames.value[op.TenantID] || `#${op.TenantID}`
}
</script>

<template>
  <div class="historical-ops">
    <ui5-message-strip design="Information" hide-close-button>
      Historical delivery request created before topology cutover — displayed as a read-only operation list.
    </ui5-message-strip>
    <ui5-table v-if="sortedOps.length">
      <!-- Native UI5 Web Component slot, not Vue's deprecated slot syntax. -->
      <!-- eslint-disable-next-line vue/no-deprecated-slot-attribute -->
      <ui5-table-header-row slot="headerRow">
        <ui5-table-header-cell>Tenant</ui5-table-header-cell>
        <ui5-table-header-cell>Artifact</ui5-table-header-cell>
        <ui5-table-header-cell>Version</ui5-table-header-cell>
        <ui5-table-header-cell>TR</ui5-table-header-cell>
        <ui5-table-header-cell>Import</ui5-table-header-cell>
        <ui5-table-header-cell>Deploy</ui5-table-header-cell>
      </ui5-table-header-row>
      <ui5-table-row v-for="op in sortedOps" :key="op.ID">
        <ui5-table-cell>
          <span>{{ tenantName(op) }}</span>
          <ui5-tag v-if="op.TenantID === sourceTenantId" design="Information" style="margin-left: 6px;">Source</ui5-tag>
        </ui5-table-cell>
        <ui5-table-cell>{{ op.ArtifactName || op.ArtifactTechID }}</ui5-table-cell>
        <ui5-table-cell>{{ op.ArtifactVersion }}</ui5-table-cell>
        <ui5-table-cell>{{ op.TransportRequestNumber || '—' }}</ui5-table-cell>
        <ui5-table-cell>{{ op.ImportState }}</ui5-table-cell>
        <ui5-table-cell>{{ op.SkipDeploy ? 'SKIPPED' : op.DeployState }}</ui5-table-cell>
      </ui5-table-row>
    </ui5-table>
    <div v-else class="empty">No operations recorded.</div>
  </div>
</template>

<style scoped>
.historical-ops {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.empty {
  color: var(--sapContent_LabelColor);
  font-size: 0.875rem;
}
</style>
