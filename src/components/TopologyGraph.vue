<script setup lang="ts">
import { computed } from 'vue'
import { VueFlow, type Edge, type Node } from '@vue-flow/core'
import '@ui5/webcomponents/dist/Tag.js'
import '@ui5/webcomponents/dist/Text.js'
import { layoutNodes } from '@/service/api'
import type { ResolvedTopology, TopologyDocument } from '@/service/model'

const props = defineProps<{
  resolvedTopology?: ResolvedTopology | null
  document?: TopologyDocument | null
  height?: string
}>()

interface StageNodeData {
  name: string
  role: 'SOURCE' | 'STAGE'
  gate: string
  members: string[]
  excludedCount: number
}

function gateLabel(entry?: { requireApproval: boolean }, exit?: { threshold: string; n?: number }): string {
  const parts: string[] = []
  if (entry?.requireApproval) parts.push('approval')
  if (exit) {
    parts.push(`exit: ${exit.threshold === 'AT_LEAST_N' ? `≥${exit.n ?? ''}` : exit.threshold}`)
  }
  return parts.join(' · ')
}

const graph = computed(() => {
  const rawNodes: Node<StageNodeData>[] = []
  const rawEdges: Edge[] = []

  if (props.resolvedTopology && props.resolvedTopology.stages.length > 0) {
    const excludedByStage: Record<string, number> = {}
    for (const ex of props.resolvedTopology.report.excluded ?? []) {
      excludedByStage[ex.stage] = (excludedByStage[ex.stage] ?? 0) + 1
    }
    for (const st of props.resolvedTopology.stages) {
      rawNodes.push({
        id: `stage-${st.name}`,
        type: 'topology-stage',
        position: { x: 0, y: 0 },
        width: 220,
        height: 110,
        data: {
          name: st.name,
          role: st.role,
          gate: st.role === 'SOURCE' ? 'source' : gateLabel(st.entry, st.exit),
          members: st.members.map(m => m.tenant),
          excludedCount: excludedByStage[st.name] ?? 0,
        },
      })
      if (st.upstream) {
        rawEdges.push({
          id: `edge-${st.upstream}-to-${st.name}`,
          source: `stage-${st.upstream}`,
          target: `stage-${st.name}`,
          animated: true,
        })
      }
    }
  } else if (props.document && props.document.stages.length > 0) {
    const names = new Set(props.document.stages.map(s => s.name).filter(Boolean))
    for (const st of props.document.stages) {
      if (!st.name) continue
      const isSource = !st.upstream
      const members = [...(st.members?.tenants ?? [])]
      if (st.members?.selector && Object.keys(st.members.selector).length > 0) {
        const sel = Object.entries(st.members.selector).map(([k, v]) => `${k}=${v}`).join(', ')
        members.push(`selector{${sel}}`)
      }
      rawNodes.push({
        id: `stage-${st.name}`,
        type: 'topology-stage',
        position: { x: 0, y: 0 },
        width: 220,
        height: 110,
        data: {
          name: st.name,
          role: isSource ? 'SOURCE' : 'STAGE',
          gate: isSource ? 'source' : gateLabel(st.entry, st.exit),
          members,
          excludedCount: 0,
        },
      })
      if (st.upstream && names.has(st.upstream)) {
        rawEdges.push({
          id: `edge-${st.upstream}-to-${st.name}`,
          source: `stage-${st.upstream}`,
          target: `stage-${st.name}`,
          animated: false,
        })
      }
    }
  }

  if (rawNodes.length === 0) return { nodes: [], edges: [] }
  return layoutNodes(rawNodes, rawEdges, 'LR')
})
</script>

<template>
  <div class="topology-graph-wrap" :style="{ height: height || '280px' }">
    <div v-if="graph.nodes.length === 0" class="empty">
      No stages to visualize.
    </div>
    <VueFlow
      v-else
      :nodes="graph.nodes"
      :edges="graph.edges"
      :nodes-draggable="false"
      :pan-on-drag="true"
      :zoom-on-scroll="false"
      :zoom-on-pinch="false"
      fit-view-on-init
      style="width: 100%; height: 100%;"
    >
      <template #node-topology-stage="slotProps">
        <div class="stage-card" :class="{ 'stage-source': slotProps.data.role === 'SOURCE' }">
          <div class="stage-card-head">
            <strong class="stage-name">{{ slotProps.data.name }}</strong>
            <ui5-tag :design="slotProps.data.role === 'SOURCE' ? 'Information' : 'Neutral'">
              {{ slotProps.data.role }}
            </ui5-tag>
          </div>
          <div v-if="slotProps.data.gate" class="stage-gate">{{ slotProps.data.gate }}</div>
          <div class="stage-members">
            <ui5-tag
              v-for="m in slotProps.data.members.slice(0, 6)"
              :key="m"
              design="Positive"
            >
              {{ m }}
            </ui5-tag>
            <ui5-tag v-if="slotProps.data.members.length > 6" design="Neutral">
              +{{ slotProps.data.members.length - 6 }} more
            </ui5-tag>
            <span v-if="slotProps.data.members.length === 0" class="muted">no members</span>
          </div>
          <div v-if="slotProps.data.excludedCount > 0" class="stage-excluded">
            {{ slotProps.data.excludedCount }} excluded
          </div>
        </div>
      </template>
    </VueFlow>
  </div>
</template>

<style scoped>
.topology-graph-wrap {
  border: 1px solid var(--sapList_BorderColor, #ddd);
  border-radius: 6px;
  background: var(--sapShell_Background, #fafafa);
  overflow: hidden;
  width: 100%;
}
.empty {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--sapContent_LabelColor);
  font-size: 0.875rem;
}
.stage-card {
  width: 210px;
  padding: 0.5rem 0.65rem;
  border-radius: 6px;
  border: 1px solid var(--sapList_BorderColor, #ccc);
  background: var(--sapTile_Background, #fff);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}
.stage-source {
  border-color: var(--sapInformativeBorderColor, #0a6ed1);
}
.stage-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.35rem;
}
.stage-name {
  font-size: 0.875rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.stage-gate {
  font-size: 0.75rem;
  color: var(--sapContent_LabelColor, #556b82);
}
.stage-members {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}
.stage-excluded {
  font-size: 0.75rem;
  color: var(--sapCriticalTextColor, #b44f00);
}
.muted {
  font-size: 0.75rem;
  color: var(--sapContent_LabelColor);
}
</style>
