<script setup lang="ts">
import { computed } from 'vue'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/MessageStrip.js'
import '@ui5/webcomponents-icons/dist/refresh.js'
import type { DrDriftChange, DrDriftReport } from '@/service/model'
import { driftRequiresRecreate } from '@/service/drift'

const props = defineProps<{
  drift: DrDriftReport | null
  frozen: boolean
  canRefresh: boolean
  refreshing?: boolean
}>()

defineEmits<{
  (e: 'refresh'): void
}>()

const visible = computed(() => {
  const d = props.drift
  if (!d || !d.computed) return false
  return Boolean(d.unavailable) || d.changes.length > 0 || Boolean(d.ruleTopologyNote)
})

const recreateRequired = computed(() => driftRequiresRecreate(props.drift))

const revisionSummary = computed(() => {
  const d = props.drift
  if (!d || !d.snapRevision) return ''
  if (d.nowRevision && d.nowRevision !== d.snapRevision) {
    return `Based on revision ${d.snapRevision} · topology is now at revision ${d.nowRevision}`
  }
  return `Based on revision ${d.snapRevision}`
})

const unavailableText = computed(() => {
  const d = props.drift
  if (!d?.unavailable) return ''
  if (d.unavailable === 'TOPOLOGY_DELETED') {
    const name = d.topologyName ? ` "${d.topologyName}"` : ''
    const action = props.frozen ? '' : ' The resolved topology can no longer be refreshed; recreate the delivery request to use a current topology.'
    return `Bound topology${name} has been deleted — drift cannot be computed.${action}`
  }
  if (d.unavailable === 'TMS_UNREADABLE') {
    return 'Central TMS is currently unreadable — topology drift cannot be computed.'
  }
  return `Drift unavailable (${d.unavailable}).`
})

const formattedItems = computed<string[]>(() => {
  const d = props.drift
  if (!d || !d.changes.length) return []
  const items: string[] = []
  for (const c of d.changes) {
    items.push(...formatChange(c))
  }
  return items
})

function formatChange(c: DrDriftChange): string[] {
  switch (c.kind) {
    case 'MEMBERS_ADDED': {
      const list = (c.tenants ?? []).join(', ')
      return [`+${list}: currently in stage "${c.stage}", not included in this DR`]
    }
    case 'MEMBERS_REMOVED': {
      const byTenant = new Map((c.excluded ?? []).map(ex => [ex.tenant, ex]))
      return (c.tenants ?? []).map(name => {
        const ex = byTenant.get(name)
        if (ex) {
          const detail = ex.detail ? ` — ${ex.detail}` : ''
          return `−${name} [${c.stage}]: ${ex.cause}${detail} (still in this DR)`
        }
        return `−${name}: no longer in stage "${c.stage}" (still in this DR)`
      })
    }
    case 'STAGE_ADDED': {
      const members = c.tenants?.length ? ` (${c.tenants.join(', ')})` : ''
      return [`+Stage "${c.stage}" added${members}`]
    }
    case 'STAGE_REMOVED': {
      const members = c.tenants?.length ? ` (${c.tenants.join(', ')})` : ''
      return [`−Stage "${c.stage}" removed${members}`]
    }
    case 'SOURCE_TENANT_CHANGED':
      return [`Source tenant changed: ${c.from || '—'} → ${c.to || '—'}`]
    case 'TRANSPORT_MODE_CHANGED':
      return [`Transport mode changed: ${c.from || '—'} → ${c.to || '—'}`]
    case 'UPSTREAM_CHANGED':
      return [`Stage "${c.stage}" upstream changed: ${c.from || '—'} → ${c.to || '—'}`]
    case 'ENTRY_CHANGED':
      return [`Stage "${c.stage}" entry gate changed: ${c.from || '—'} → ${c.to || '—'}`]
    case 'EXIT_CHANGED':
      return [`Stage "${c.stage}" exit gate changed: ${c.from || '—'} → ${c.to || '—'}`]
    default: {
      const stage = c.stage ? ` [${c.stage}]` : ''
      const list = c.tenants?.length ? ` ${c.tenants.join(', ')}` : ''
      return [`${c.kind}${stage}${list}`]
    }
  }
}
</script>

<template>
  <div v-if="visible && drift" class="drift-banner">
    <ui5-message-strip
      v-if="drift.unavailable"
      :design="drift.unavailable === 'TOPOLOGY_DELETED' ? 'Critical' : 'Information'"
      hide-close-button
    >
      {{ unavailableText }}
    </ui5-message-strip>

    <div v-if="formattedItems.length" class="drift-card">
      <div class="drift-header">
        <div class="drift-title-group">
          <strong>Topology Drift Detected</strong>
          <span class="drift-subtitle">
            <template v-if="frozen">
              This delivery request is frozen — if recreated now, the delivery scope would differ.
            </template>
            <template v-else-if="recreateRequired">
              The source tenant or transport mode has changed — the resolved topology cannot be refreshed; recreate the delivery request to use the current topology.
            </template>
            <template v-else>
              Topology or environment has changed since this draft was resolved — you can refresh the resolved topology.
            </template>
          </span>
          <span v-if="revisionSummary" class="drift-rev">{{ revisionSummary }}</span>
        </div>
        <ui5-button
          v-if="canRefresh && !recreateRequired"
          icon="refresh"
          design="Emphasized"
          :disabled="refreshing"
          @click="$emit('refresh')"
        >
          {{ refreshing ? 'Refreshing…' : 'Refresh Topology' }}
        </ui5-button>
      </div>
      <ul class="drift-list">
        <li v-for="(line, idx) in formattedItems" :key="idx">{{ line }}</li>
      </ul>
    </div>

    <ui5-message-strip
      v-if="drift.ruleTopologyNote"
      design="Information"
      hide-close-button
    >
      {{ drift.ruleTopologyNote }}
    </ui5-message-strip>
  </div>
</template>

<style scoped>
.drift-banner {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}
.drift-card {
  border: 1px solid var(--sapWarningBorderColor, #df6e0c);
  background: var(--sapWarningBackground, #fef7f1);
  border-radius: 6px;
  padding: 0.65rem 0.9rem;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.drift-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.drift-title-group {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.drift-subtitle {
  font-size: 0.875rem;
}
.drift-rev {
  font-size: 0.8rem;
  color: var(--sapContent_LabelColor, #556b82);
}
.drift-list {
  margin: 0.15rem 0 0 1.25rem;
  padding: 0;
  font-size: 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
</style>
