<template>
  <HistoricalOpsTable
    v-if="!deliveryRequest?.resolvedTopology"
    :operations="deliveryRequest?.ArtifactTenantOperations || []"
    :cpi-tenants="cpiTenants"
    :source-tenant-id="deliveryRequest?.SourceTenant?.ID"
  />
  <VueFlow
    v-else
    key="cpi-transport-flow-view"
    :nodes="graph.nodes"
    :edges="graph.edges"
    :nodes-draggable="false"
    :pan-on-drag="true"
    :zoom-on-scroll="true"
    :zoom-on-pinch="false"
    fit-view-on-init
  >
    <template #node-cpi-transport="slotProps">
      <CpiTransportNode
        v-bind="slotProps"
        @import-artifact="onImportArtifact"
        @deploy-artifact="onDeployArtifact"
        @import-all="onImportAll"
        @deploy-all="onDeployAll"
      />
    </template>
    <MiniMap pannable zoomable />
  </VueFlow>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { VueFlow, type Edge, type Node } from '@vue-flow/core'
import { DeployOps, ImportOps, layoutNodes } from '@/service/api'
import type {
  ArtifactTenantOperation,
  CpiTenant,
  DeliveryRequest,
  ResolvedStage,
} from '@/service/model'
import CpiTransportNode from '@/components/CpiTransportNode.vue'
import HistoricalOpsTable from '@/components/HistoricalOpsTable.vue'
import { MiniMap } from '@vue-flow/minimap'

const props = defineProps({
  deliveryRequest: {
    type: Object as () => DeliveryRequest,
    required: true,
  },
  cpiTenants: {
    type: Array as () => CpiTenant[],
    required: true,
  },
  tenantToOps: {
    type: Object as () => { [key: number]: { [key: string]: ArtifactTenantOperation } },
    required: true,
  },
})

const tenantById = computed<Record<number, CpiTenant>>(() => {
  const map: Record<number, CpiTenant> = {}
  for (const t of props.cpiTenants) {
    map[t.ID] = t
  }
  return map
})

const nodes = computed<Node[]>(() => {
  const plan = props.deliveryRequest?.resolvedTopology
  if (!plan) return []
  const out: Node[] = []
  for (const stage of plan.stages) {
    const isSource = stage.role === 'SOURCE'
    for (const member of stage.members) {
      const tenant = tenantById.value[member.tenantId] ?? ({ ID: member.tenantId, Name: member.tenant } as CpiTenant)
      out.push({
        id: `tenant-${member.tenantId}`,
        data: {
          NodeID: tenant.TmsSourceNodeID || 0,
          TenantID: member.tenantId,
          TrToOp: props.tenantToOps[member.tenantId] || {},
          IsSource: isSource,
          Tenant: tenant,
        },
        position: { x: 0, y: 0 },
        type: 'cpi-transport',
        width: isSource ? 100 : 800,
        height: isSource ? 200 : 400,
      })
    }
  }
  return out
})

const edges = computed<Edge[]>(() => {
  const plan = props.deliveryRequest?.resolvedTopology
  if (!plan) return []
  const byName: Record<string, ResolvedStage> = {}
  for (const st of plan.stages) {
    byName[st.name] = st
  }
  const out: Edge[] = []
  for (const stage of plan.stages) {
    if (!stage.upstream) continue
    const parent = byName[stage.upstream]
    if (!parent) continue
    for (const src of parent.members) {
      for (const dst of stage.members) {
        out.push({
          id: `e-tenant-${src.tenantId}-to-tenant-${dst.tenantId}`,
          source: `tenant-${src.tenantId}`,
          target: `tenant-${dst.tenantId}`,
          animated: true,
          label: `${parent.name} → ${stage.name}`,
        })
      }
    }
  }
  return out
})

const graph = computed(() => layoutNodes(nodes.value, edges.value, 'TB'))

async function onImportArtifact(payload: { tenant: CpiTenant; artifactOp: ArtifactTenantOperation }) {
  await ImportOps([payload.artifactOp.ID], payload.tenant.ID, props.deliveryRequest.ID)
}
async function onDeployArtifact(payload: { tenant: CpiTenant; artifactOp: ArtifactTenantOperation }) {
  await DeployOps([payload.artifactOp.ID], payload.tenant.ID, props.deliveryRequest.ID)
}
async function onImportAll(payload: { tenant: CpiTenant; artifactOps: ArtifactTenantOperation[] }) {
  await ImportOps(
    payload.artifactOps.map(op => op.ID),
    payload.tenant.ID,
    props.deliveryRequest.ID,
  )
}
async function onDeployAll(payload: { tenant: CpiTenant; artifactOps: ArtifactTenantOperation[] }) {
  await DeployOps(
    payload.artifactOps.map(op => op.ID),
    payload.tenant.ID,
    props.deliveryRequest.ID,
  )
}
</script>
