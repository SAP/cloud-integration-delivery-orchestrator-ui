<script setup lang="ts">
import { computed } from 'vue'
import '@ui5/webcomponents/dist/Tag.js'
import '@ui5/webcomponents/dist/Text.js'
import '@ui5/webcomponents/dist/MessageStrip.js'
import type { ResolvedStage, ResolvedTopology, TopologyChange, TopologyExclusion, TopologyIssue } from '@/service/model'

const props = defineProps<{
  resolvedTopology: ResolvedTopology | null
  rejections?: TopologyIssue[]
  violations?: TopologyIssue[]
  warnings?: TopologyIssue[]
  changes?: TopologyChange[]
}>()

// Stages arrive parents-first; depth is derived from the upstream chain.
const stages = computed<{ stage: ResolvedStage; depth: number; excluded: TopologyExclusion[] }[]>(() => {
  const resolved = props.resolvedTopology
  if (!resolved) return []
  const depth: Record<string, number> = {}
  return resolved.stages.map(s => {
    depth[s.name] = s.upstream ? (depth[s.upstream] ?? 0) + 1 : 0
    return {
      stage: s,
      depth: depth[s.name],
      excluded: (resolved.report.excluded ?? []).filter(x => x.stage === s.name),
    }
  })
})

const allWarnings = computed(() => [...(props.warnings ?? []), ...(props.resolvedTopology?.report.warnings ?? [])])

const causeDesign: Record<string, string> = {
  SPEC_EXCLUDE: 'Neutral',
  NOT_READY: 'Critical',
  UNREACHABLE: 'Negative',
  NOT_FOUND: 'Negative',
}

function gate(s: ResolvedStage): string {
  if (s.role === 'SOURCE') return 'source'
  const parts: string[] = []
  if (s.entry?.requireApproval) parts.push('entry: approval')
  if (s.exit) parts.push(s.exit.threshold === 'AT_LEAST_N' ? `exit: ≥ ${s.exit.n}` : `exit: ${s.exit.threshold}`)
  return parts.join(' · ')
}

function changeText(c: TopologyChange): string {
  const t = c.tenants?.length ? ` ${c.tenants.join(', ')}` : ''
  const ft = c.from !== undefined || c.to !== undefined ? ` (${c.from || '—'} → ${c.to || '—'})` : ''
  return `${c.kind}${c.stage ? ` [${c.stage}]` : ''}${ft}${t}`
}
</script>

<template>
  <div class="resolved-panel">
    <ui5-message-strip v-for="(e, i) in violations ?? []" :key="`e${i}`" design="Negative" hide-close-button>
      {{ e.path ? `${e.path}: ` : '' }}{{ e.message }}
    </ui5-message-strip>

    <ui5-message-strip v-for="(r, i) in rejections ?? []" :key="`r${i}`" design="Critical" hide-close-button>
      DR creation would be rejected: {{ r.message }}
    </ui5-message-strip>

    <ui5-message-strip v-for="(w, i) in allWarnings" :key="`w${i}`" design="Information" hide-close-button>
      {{ w.code }}{{ w.stage ? ` [${w.stage}]` : '' }}: {{ w.message }}{{ w.tenants?.length ? ` (${w.tenants.join(', ')})` : '' }}
    </ui5-message-strip>

    <div v-if="changes && changes.length" class="changes">
      <ui5-text class="section-title">Changes compared with the current revision</ui5-text>
      <div v-for="(c, i) in changes" :key="`c${i}`" class="mono">{{ changeText(c) }}</div>
    </div>

    <template v-if="resolvedTopology">
      <ui5-text class="section-title">
        Resolved topology · {{ resolvedTopology.transportMode }}
      </ui5-text>
      <div v-for="row in stages" :key="row.stage.name" class="stage" :style="{ marginLeft: `${row.depth * 1.5}rem` }">
        <div class="stage-header">
          <span class="stage-name">{{ row.stage.name }}</span>
          <ui5-text class="stage-gate">{{ gate(row.stage) }}</ui5-text>
        </div>
        <div class="members">
          <ui5-tag v-for="m in row.stage.members" :key="m.tenantId" design="Positive">{{ m.tenant }}</ui5-tag>
          <ui5-text v-if="row.stage.members.length === 0" class="muted">no remaining members</ui5-text>
        </div>
        <div v-for="x in row.excluded" :key="`${x.tenant}-${x.cause}`" class="excluded">
          <ui5-tag :design="causeDesign[x.cause] ?? 'Neutral'">{{ x.cause }}</ui5-tag>
          <ui5-text>{{ x.tenant }}{{ x.detail ? ` — ${x.detail}` : '' }}</ui5-text>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.resolved-panel { display: flex; flex-direction: column; gap: 0.5rem; }
.section-title { font-weight: bold; margin-top: 0.5rem; }
.stage { border-left: 3px solid var(--sapList_BorderColor, #ddd); padding: 0.25rem 0 0.25rem 0.75rem; }
.stage-header { display: flex; gap: 0.75rem; align-items: baseline; }
.stage-name { font-weight: bold; }
.stage-gate { font-size: 0.8rem; color: var(--sapContent_LabelColor); }
.members { display: flex; flex-wrap: wrap; gap: 0.25rem; margin: 0.25rem 0; }
.excluded { display: flex; gap: 0.5rem; align-items: center; font-size: 0.8rem; margin: 0.15rem 0; }
.muted { color: var(--sapContent_LabelColor); font-size: 0.8rem; }
.mono { font-family: var(--sapFontMonospaceFamily, monospace); font-size: 0.8rem; }
.changes { display: flex; flex-direction: column; gap: 0.15rem; }
</style>
