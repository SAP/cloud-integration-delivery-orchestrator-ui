<template>
    <HistoricalOpsTable
        v-if="!deliveryRequest?.resolvedTopology"
        :operations="deliveryRequest?.ArtifactTenantOperations || []"
        :cpi-tenants="cpiTenants"
        :source-tenant-id="deliveryRequest?.SourceTenant?.ID"
    />
    <VueFlow
        v-else
        key="delivery-flow-view"
        :nodes="graph.nodes"
        :edges="graph.edges"
        style="width: 100%; min-height: 300px;"
        :nodes-draggable="false"
        :pan-on-drag="true"
        :zoom-on-scroll="false"
        :zoom-on-pinch="false"
        fit-view-on-init
    >
        <template #node-deliver-group="slotProps">
            <DeliverGroupNode
                v-bind="slotProps"
                :loading="isLoadingStage(slotProps.data.label)"
                @import-only="onImportOnly(slotProps.data.label, $event)"
                @deploy-only="onDeployOnly(slotProps.data.label, $event)"
            />
        </template>
    </VueFlow>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { VueFlow, type Edge, type Node } from '@vue-flow/core'
import type { ArtifactTenantOperation, CpiTenant, DeliveryRequest } from '@/service/model'
import { DeployOps, ImportOps, layoutNodes } from '@/service/api'
import DeliverGroupNode from '@/components/DeliverGroupNode.vue'
import HistoricalOpsTable from '@/components/HistoricalOpsTable.vue'

const props = defineProps<{
    deliveryRequest: DeliveryRequest
    cpiTenants: CpiTenant[]
    tenantToOps: { [key: number]: { [key: string]: ArtifactTenantOperation } }
}>()

const tenantById = computed<Record<number, CpiTenant>>(() => {
    const map: Record<number, CpiTenant> = {}
    for (const t of props.cpiTenants) {
        map[t.ID] = t
    }
    return map
})

const stageNodes = computed<Node[]>(() => {
    const plan = props.deliveryRequest?.resolvedTopology
    if (!plan) return []
    const hasChildren: Record<string, boolean> = {}
    for (const st of plan.stages) {
        if (st.upstream) hasChildren[st.upstream] = true
    }
    return plan.stages.map(stage => {
        const tenants: CpiTenant[] = stage.members.map(m =>
            tenantById.value[m.tenantId] ?? ({ ID: m.tenantId, Name: m.tenant } as CpiTenant),
        )
        return {
            id: `n-stage-${stage.name}`,
            data: {
                label: stage.name,
                sourceNodeId: 0,
                tenants,
                isSource: stage.role === 'SOURCE',
                isTail: !hasChildren[stage.name],
                tenantToOps: props.tenantToOps,
            },
            position: { x: 0, y: 0 },
            type: 'deliver-group',
            width: 300,
            height: 200,
        }
    })
})

const stageEdges = computed<Edge[]>(() => {
    const plan = props.deliveryRequest?.resolvedTopology
    if (!plan) return []
    return plan.stages
        .filter(stage => !!stage.upstream)
        .map(stage => ({
            id: `e-(n-stage-${stage.upstream})-to-(n-stage-${stage.name})`,
            source: `n-stage-${stage.upstream}`,
            target: `n-stage-${stage.name}`,
            animated: true,
            style: { strokeWidth: 3 },
        }))
})

const graph = computed(() => layoutNodes(stageNodes.value, stageEdges.value))

watch(stageNodes, async (newNodes) => {
    await nextTick()
    for (const node of newNodes) {
        const el = document.getElementById(node.id)
        const { width, height } = el?.getBoundingClientRect() ?? {}
        if (width) node.width = width
        if (height) node.height = height
    }
}, { deep: true })

const loadingStages = ref<Set<string>>(new Set())

function isLoadingStage(stageName: string): boolean {
    return loadingStages.value.has(stageName)
}

async function onImportOnly(stageName: string, payload: { tenantIDs: number[] }) {
    loadingStages.value.add(stageName)
    try {
        const tasks: Promise<unknown>[] = []
        payload.tenantIDs.forEach(tID => {
            const ops = Object.values(props.tenantToOps[tID] || {}).map(op => op.ID)
            if (ops.length > 0) {
                tasks.push(ImportOps(ops, tID, props.deliveryRequest.ID))
            }
        })
        await Promise.all(tasks)
    } finally {
        loadingStages.value.delete(stageName)
    }
}

async function onDeployOnly(stageName: string, payload: { tenantIDs: number[] }) {
    loadingStages.value.add(stageName)
    try {
        const tasks: Promise<unknown>[] = []
        payload.tenantIDs.forEach(tID => {
            const ops = Object.values(props.tenantToOps[tID] || {}).map(op => op.ID)
            if (ops.length > 0) {
                tasks.push(DeployOps(ops, tID, props.deliveryRequest.ID))
            }
        })
        await Promise.all(tasks)
    } finally {
        loadingStages.value.delete(stageName)
    }
}
</script>
