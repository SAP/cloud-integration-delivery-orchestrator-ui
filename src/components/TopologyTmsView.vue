<script setup lang="ts">
import { computed } from 'vue'
import { VueFlow, type Edge, type Node } from '@vue-flow/core'
import '@ui5/webcomponents/dist/MessageStrip.js'
import '@ui5/webcomponents/dist/Tag.js'
import '@ui5/webcomponents/dist/Text.js'
import '@ui5/webcomponents/dist/BusyIndicator.js'
import { layoutNodes } from '@/service/api'
import type { TmsRouteKind, TmsView, TmsViewNode } from '@/service/model'

const props = defineProps<{
  view: TmsView | null
  loading?: boolean
  error?: string
  height?: string
}>()

const routeColor: Record<TmsRouteKind, string> = {
  SUPPORT: '#107e3e',
  W1: '#e76500',
  W2: '#0a6ed1',
  OTHER: '#89919a',
}

const graph = computed(() => {
  const v = props.view
  if (!v || !v.available || v.nodes.length === 0) return { nodes: [], edges: [] }

  const rawNodes: Node<TmsViewNode>[] = v.nodes.map(n => ({
    id: `tms-node-${n.nodeId}`,
    type: 'tms-node',
    position: { x: 0, y: 0 },
    width: 190,
    height: 82,
    data: n,
  }))

  const rawEdges: Edge[] = v.routes.map((r, idx) => ({
    id: `tms-route-${idx}-${r.sourceNodeId}-${r.targetNodeId}`,
    source: `tms-node-${r.sourceNodeId}`,
    target: `tms-node-${r.targetNodeId}`,
    label: r.kind === 'OTHER' ? undefined : r.kind,
    animated: r.kind === 'SUPPORT',
    style: {
      stroke: routeColor[r.kind],
      strokeWidth: r.kind === 'SUPPORT' ? 2.5 : 1.75,
      strokeDasharray: r.kind === 'W1' || r.kind === 'W2' ? '5 4' : undefined,
    },
  }))

  // Render missing R2 routes as red dashed edges from each remaining upstream node.
  v.missingRoutes.forEach((m, idx) => {
    m.upstreamNodeIds.forEach((upNodeId, uIdx) => {
      if (!upNodeId) return
      rawEdges.push({
        id: `tms-missing-${idx}-${uIdx}-${upNodeId}-${m.targetNodeId}`,
        source: `tms-node-${upNodeId}`,
        target: `tms-node-${m.targetNodeId}`,
        label: 'R2 missing',
        style: {
          stroke: '#bb0000',
          strokeWidth: 2,
          strokeDasharray: '4 4',
        },
      })
    })
  })

  return layoutNodes(rawNodes, rawEdges, 'LR')
})
</script>

<template>
  <div class="tms-view">
    <div class="tms-view-head">
      <strong>Central TMS Routes (Read-Only)</strong>
      <div v-if="view?.available" class="legend">
        <span class="legend-item"><i class="swatch support" />Support</span>
        <span class="legend-item"><i class="swatch w1" />W1 External</span>
        <span class="legend-item"><i class="swatch w2" />W2 Cross-stage</span>
        <span class="legend-item"><i class="swatch r2" />R2 Missing</span>
        <span class="legend-item"><i class="swatch other" />Other</span>
      </div>
    </div>

    <ui5-busy-indicator v-if="loading" active size="Small" />
    <ui5-message-strip v-else-if="error" design="Negative" hide-close-button>
      {{ error }}
    </ui5-message-strip>
    <ui5-message-strip v-else-if="view && !view.available" design="Critical" hide-close-button>
      Central TMS view is unavailable ({{ view.unavailableReason || 'UNKNOWN' }}{{ view.unavailableDetail ? `: ${view.unavailableDetail}` : '' }}).
    </ui5-message-strip>

    <template v-else-if="view && view.available">
      <div class="tms-graph-wrap" :style="{ height: height || '280px' }">
        <div v-if="graph.nodes.length === 0" class="empty">No cTMS nodes found.</div>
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
          <template #node-tms-node="slotProps">
            <div
              class="tms-node-card"
              :class="{
                'tms-outside': !slotProps.data.inTopology,
                'tms-not-ready': slotProps.data.inTopology && !slotProps.data.ready,
              }"
            >
              <div class="tms-node-title">
                <strong>{{ slotProps.data.nodeName }}</strong>
                <span class="muted">#{{ slotProps.data.nodeId }}</span>
              </div>
              <div class="tms-node-meta">
                <ui5-tag v-if="slotProps.data.stage" design="Information">{{ slotProps.data.stage }}</ui5-tag>
                <ui5-tag v-else design="Neutral">outside</ui5-tag>
                <span class="tenants">
                  {{ slotProps.data.tenants.length ? slotProps.data.tenants.join(', ') : 'unbound' }}
                </span>
              </div>
            </div>
          </template>
        </VueFlow>
      </div>

      <div v-if="view.missingRoutes.length || view.warnings.length" class="diagnostics">
        <ui5-message-strip
          v-for="(m, idx) in view.missingRoutes"
          :key="`r2-${idx}`"
          design="Negative"
          hide-close-button
        >
          [R2 missing] {{ m.fromStage }} → {{ m.toStage }} · {{ m.targetTenant }} ({{ m.targetNodeName }}): {{ m.detail }}
        </ui5-message-strip>
        <ui5-message-strip
          v-for="(w, idx) in view.warnings"
          :key="`w-${idx}`"
          design="Critical"
          hide-close-button
        >
          [{{ w.code }}]{{ w.stage ? ` ${w.stage}:` : '' }} {{ w.message }}
        </ui5-message-strip>
      </div>
    </template>
  </div>
</template>

<style scoped>
.tms-view {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.tms-view-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.legend {
  display: flex;
  gap: 0.65rem;
  flex-wrap: wrap;
  font-size: 0.75rem;
  color: var(--sapContent_LabelColor);
}
.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}
.swatch {
  display: inline-block;
  width: 14px;
  height: 3px;
}
.swatch.support { background: #107e3e; }
.swatch.w1 { border-top: 2px dashed #e76500; height: 0; }
.swatch.w2 { border-top: 2px dashed #0a6ed1; height: 0; }
.swatch.r2 { border-top: 2px dashed #bb0000; height: 0; }
.swatch.other { background: #89919a; }

.tms-graph-wrap {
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
.tms-node-card {
  width: 182px;
  padding: 0.45rem 0.6rem;
  border-radius: 6px;
  border: 1px solid var(--sapList_BorderColor, #ccc);
  background: var(--sapTile_Background, #fff);
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.tms-outside {
  opacity: 0.7;
  border-style: dashed;
}
.tms-not-ready {
  border-color: var(--sapWarningBorderColor, #df6e0c);
}
.tms-node-title {
  display: flex;
  justify-content: space-between;
  gap: 0.25rem;
  font-size: 0.8rem;
}
.tms-node-meta {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}
.tenants {
  font-size: 0.75rem;
  color: var(--sapContent_LabelColor);
}
.muted {
  color: var(--sapContent_LabelColor);
  font-size: 0.75rem;
}
.diagnostics {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
</style>
