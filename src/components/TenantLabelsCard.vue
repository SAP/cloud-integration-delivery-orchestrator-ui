<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/SuggestionItem.js'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/CheckBox.js'
import '@ui5/webcomponents/dist/MessageStrip.js'
import '@ui5/webcomponents/dist/Tag.js'
import '@ui5/webcomponents/dist/Text.js'
import '@ui5/webcomponents-icons/dist/decline.js'
import '@ui5/webcomponents-icons/dist/add.js'
import { ApplyTenantLabels, GetLabelUsage, GetTenantTopologies, PlanTenantLabels } from '@/service/api'
import type { HttpError } from '@/service/http'
import type { LabelPlanResult, LabelUsage, TenantTopologyMembership } from '@/service/model'

// Labels are edited through plan → confirm → apply (RFC 032 P1 Decision 8).
// Editing requires CpiTenant.Manage + DeliveryRule.Manage (D8).
const props = defineProps<{
  tenantId: number
  labels: Record<string, string> | null | undefined
  canEdit: boolean
}>()

const emit = defineEmits<{ (e: 'updated', labels: Record<string, string>): void }>()

type Row = { key: string; value: string }

const rows = ref<Row[]>([])
const usage = ref<LabelUsage[]>([])
const memberships = ref<TenantTopologyMembership[]>([])
const plan = ref<LabelPlanResult | null>(null)
const plannedFor = ref('')
const confirmMove = ref(false)
const error = ref('')
const busy = ref(false)

function reset() {
  rows.value = Object.entries(props.labels ?? {}).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => ({ key, value }))
  plan.value = null
  plannedFor.value = ''
  confirmMove.value = false
  error.value = ''
}

async function load() {
  reset()
  const [u, m] = await Promise.all([GetLabelUsage(), GetTenantTopologies(props.tenantId)])
  usage.value = u ?? []
  memberships.value = m ?? []
}

watch(() => props.tenantId, load)
onMounted(load)

const current = computed<Record<string, string>>(() => {
  const out: Record<string, string> = {}
  for (const r of rows.value) {
    if (r.key.trim()) out[r.key.trim()] = r.value.trim()
  }
  return out
})
const currentKey = computed(() => JSON.stringify(Object.entries(current.value).sort()))
const duplicateKeys = computed(() => {
  const seen = new Set<string>()
  return rows.value.some(r => {
    const k = r.key.trim()
    if (!k) return false
    if (seen.has(k)) return true
    seen.add(k)
    return false
  })
})
const canApply = computed(() =>
  !busy.value && plan.value !== null && plannedFor.value === currentKey.value &&
  plan.value.violations.length === 0 && (!plan.value.requiresConfirm || confirmMove.value),
)

function valuesFor(key: string) {
  return usage.value.find(u => u.key === key.trim())?.values ?? []
}

function addRow() {
  rows.value.push({ key: '', value: '' })
}

function removeRow(i: number) {
  rows.value.splice(i, 1)
}

function onFailure(e: unknown) {
  const err = e as HttpError
  if (err.data?.code === 'LABELS_CHANGED') {
    // Someone else changed the labels after this plan: it is stale, preview again.
    plan.value = null
    plannedFor.value = ''
  } else if (err.data?.errors) {
    plan.value = err.data.errors as LabelPlanResult
  }
  error.value = err.message
}

async function preview() {
  if (duplicateKeys.value) {
    error.value = 'Each label key may appear only once.'
    return
  }
  busy.value = true
  error.value = ''
  try {
    plan.value = await PlanTenantLabels(props.tenantId, current.value)
    plannedFor.value = currentKey.value
    confirmMove.value = false
  } catch (e) {
    onFailure(e)
  } finally {
    busy.value = false
  }
}

async function apply() {
  busy.value = true
  error.value = ''
  try {
    const res = await ApplyTenantLabels(props.tenantId, current.value, confirmMove.value)
    window.$toast.success('Labels updated')
    emit('updated', res.labels)
    memberships.value = (await GetTenantTopologies(props.tenantId)) ?? []
    plan.value = null
    plannedFor.value = ''
  } catch (e) {
    onFailure(e)
  } finally {
    busy.value = false
  }
}

const changeText = (c: LabelPlanResult['changes'][number]) =>
  c.kind === 'JOIN' ? `joins stage "${c.toStage}" of ${c.topology}`
    : c.kind === 'LEAVE' ? `leaves stage "${c.fromStage}" of ${c.topology}`
      : `moves from "${c.fromStage}" to "${c.toStage}" in ${c.topology}`

const statusDesign: Record<string, string> = { MEMBER: 'Positive', NOT_READY: 'Critical', UNREACHABLE: 'Negative' }
</script>

<template>
  <div class="labels-card">
    <div class="header">
      <ui5-text class="title">Labels</ui5-text>
      <ui5-text class="muted">(matched by topology stage selectors)</ui5-text>
    </div>

    <div v-if="!canEdit" class="tags">
      <ui5-tag v-for="r in rows" :key="r.key" design="Set2">{{ r.key }}={{ r.value }}</ui5-tag>
      <ui5-text v-if="rows.length === 0" class="muted">No labels</ui5-text>
    </div>

    <template v-else>
      <div v-for="(r, i) in rows" :key="i" class="label-row">
        <ui5-input :value="r.key" placeholder="key" show-suggestions
          @input="r.key = ($event.target as HTMLInputElement).value">
          <ui5-suggestion-item v-for="u in usage" :key="u.key" :text="u.key" />
        </ui5-input>
        <ui5-text>=</ui5-text>
        <ui5-input :value="r.value" placeholder="value" show-suggestions
          @input="r.value = ($event.target as HTMLInputElement).value">
          <ui5-suggestion-item v-for="v in valuesFor(r.key)" :key="v.value" :text="v.value" :additional-text="`${v.count}`" />
        </ui5-input>
        <ui5-button icon="decline" design="Transparent" tooltip="Remove" @click="removeRow(i)" />
      </div>
      <div class="actions">
        <ui5-button icon="add" design="Transparent" @click="addRow">Add label</ui5-button>
        <ui5-button :disabled="busy" @click="preview">Preview</ui5-button>
        <ui5-button design="Emphasized" :disabled="!canApply" @click="apply">Apply</ui5-button>
      </div>

      <ui5-message-strip v-if="error" design="Negative" hide-close-button>{{ error }}</ui5-message-strip>
      <ui5-message-strip v-if="plan && plannedFor !== currentKey" design="Warning" hide-close-button>
        Labels changed after the preview. Preview again before applying.
      </ui5-message-strip>

      <template v-if="plan">
        <ui5-message-strip v-for="(v, i) in plan.violations" :key="`v${i}`" design="Negative" hide-close-button>{{ v.message }}</ui5-message-strip>
        <ui5-message-strip v-for="(w, i) in plan.warnings" :key="`w${i}`" design="Information" hide-close-button>{{ w.message }}</ui5-message-strip>
        <div v-for="(c, i) in plan.changes" :key="`c${i}`" class="change">
          <ui5-tag :design="c.kind === 'MOVE' ? 'Critical' : 'Information'">{{ c.kind }}</ui5-tag>
          <ui5-text>{{ changeText(c) }}</ui5-text>
        </div>
        <div v-if="plan.executionChanges?.length" class="execution-changes">
          <ui5-text class="subtitle">Execution member changes for future DRs</ui5-text>
          <div v-for="(c, i) in plan.executionChanges" :key="`execution${i}`">
            <div class="change">
              <ui5-tag :design="c.kind === 'MEMBERS_ADDED' ? 'Positive' : 'Critical'">
                {{ c.kind === 'MEMBERS_ADDED' ? 'ADD' : 'REMOVE' }}
              </ui5-tag>
              <ui5-text>{{ c.topology }} / {{ c.stage }}: {{ c.tenants.join(', ') }}</ui5-text>
            </div>
            <div v-for="x in c.excluded ?? []" :key="`${x.stage}-${x.tenant}`" class="muted">
              <ui5-text>{{ x.tenant }} — {{ x.cause }}{{ x.detail ? `: ${x.detail}` : '' }}</ui5-text>
            </div>
          </div>
          <ui5-text class="muted">Existing DRs are unchanged. These changes do not require additional confirmation.</ui5-text>
        </div>
        <ui5-text v-if="plan.changes.length === 0 && !plan.executionChanges?.length && plan.violations.length === 0" class="muted">No topology membership changes.</ui5-text>
        <ui5-checkbox v-if="plan.requiresConfirm" :checked="confirmMove"
          text="I confirm moving this tenant across stages"
          @change="confirmMove = ($event.target as HTMLInputElement).checked" />
      </template>
    </template>

    <div class="memberships">
      <ui5-text class="subtitle">Topologies</ui5-text>
      <div v-for="m in memberships" :key="`${m.topologyId}-${m.stage}`" class="change">
        <ui5-tag :design="statusDesign[m.status] ?? 'Neutral'">{{ m.status }}</ui5-tag>
        <ui5-text>{{ m.topology }} / {{ m.stage }} ({{ m.transportMode }}){{ m.detail ? ` — ${m.detail}` : '' }}</ui5-text>
      </div>
      <ui5-text v-if="memberships.length === 0" class="muted">Not part of any topology</ui5-text>
    </div>
  </div>
</template>

<style scoped>
.labels-card { display: flex; flex-direction: column; gap: 0.5rem; }
.header { display: flex; align-items: baseline; gap: 0.5rem; }
.title { font-weight: bold; font-size: 1rem; }
.subtitle { font-weight: bold; }
.muted { font-size: 0.8rem; color: var(--sapContent_LabelColor); }
.tags { display: flex; flex-wrap: wrap; gap: 0.25rem; }
.label-row { display: flex; align-items: center; gap: 0.5rem; }
.actions { display: flex; gap: 0.5rem; }
.change { display: flex; gap: 0.5rem; align-items: center; font-size: 0.85rem; }
.execution-changes { display: flex; flex-direction: column; gap: 0.5rem; }
.memberships { display: flex; flex-direction: column; gap: 0.25rem; margin-top: 0.5rem; }
</style>
