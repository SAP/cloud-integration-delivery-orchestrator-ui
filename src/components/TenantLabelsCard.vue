<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
import { isLabelPlanResult, isRecord, readStringValue, requestError } from '@/service/topologyGuards'
import type { LabelPlanResult, LabelUsage, TenantTopologyMembership } from '@/service/model'
import StatusAnnouncement from './StatusAnnouncement.vue'
import { useStatusAnnouncement } from '@/composables/useStatusAnnouncement'
import { labelPreviewStatus } from '@/service/topologyStatus'

// Labels are edited through plan → confirm → apply (RFC 032 P1 Decision 8).
// Editing requires CpiTenant.Manage + DeliveryRule.Manage (D8).
const props = defineProps<{
  tenantId: number
  labels: Record<string, string> | null | undefined
  canEdit: boolean
}>()

const emit = defineEmits<{
  (e: 'updated', labels: Record<string, string>): void
  (e: 'memberships', list: TenantTopologyMembership[]): void
}>()

type Row = { key: string; value: string }

const rows = ref<Row[]>([])
const usage = ref<LabelUsage[]>([])
const usageReady = ref(false)
const savedLabels = ref<Record<string, string>>({})
const memberships = ref<TenantTopologyMembership[]>([])
const plan = ref<LabelPlanResult | null>(null)
const plannedFor = ref('')
const confirmMove = ref(false)
const error = ref('')
const busy = ref(false)
const { announcement, announce, clearAnnouncement } = useStatusAnnouncement()
let generation = 0
let requestSequence = 0

function rowsFor(labels: Record<string, string>) {
  return Object.entries(labels).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => ({ key, value }))
}

function isCurrent(tenantId: number, epoch: number, request: number) {
  return tenantId === props.tenantId && epoch === generation && request === requestSequence
}

function reset() {
  clearAnnouncement()
  savedLabels.value = { ...(props.labels ?? {}) }
  rows.value = rowsFor(props.labels ?? {})
  plan.value = null
  plannedFor.value = ''
  confirmMove.value = false
  error.value = ''
}

async function load() {
  const tenantId = props.tenantId
  const epoch = ++generation
  const request = ++requestSequence
  reset()
  usage.value = []
  usageReady.value = false
  memberships.value = []
  emit('memberships', [])
  busy.value = true
  try {
    const [u, m] = await Promise.all([GetLabelUsage(), GetTenantTopologies(tenantId)])
    if (!isCurrent(tenantId, epoch, request)) return
    usage.value = u ?? []
    usageReady.value = Array.isArray(u)
    memberships.value = m ?? []
    emit('memberships', memberships.value)
  } catch (e) {
    if (isCurrent(tenantId, epoch, request)) {
      error.value = requestError(e).message
      announce(`Unable to load label usage and membership: ${error.value}`)
    }
  } finally {
    if (isCurrent(tenantId, epoch, request)) busy.value = false
  }
}

watch(() => props.tenantId, load)
onMounted(load)
onBeforeUnmount(() => { generation++; requestSequence++ })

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
const valueWithoutKey = computed(() => rows.value.some(r => !r.key.trim() && !!r.value.trim()))
const previewStale = computed(() =>
  plan.value !== null && (plannedFor.value !== currentKey.value || valueWithoutKey.value || duplicateKeys.value),
)
const canApply = computed(() =>
  !busy.value && plan.value !== null && !previewStale.value &&
  plan.value.violations.length === 0 && (!plan.value.requiresConfirm || confirmMove.value),
)

const usageByKey = computed(() => new Map(usage.value.map((item): [string, LabelUsage] => [item.key, item])))

function keysFor(input: string) {
  const query = input.trim().toLowerCase()
  return usage.value.filter(item => item.key.toLowerCase().includes(query))
}

function valuesFor(key: string, input: string) {
  const query = input.trim().toLowerCase()
  return (usageByKey.value.get(key.trim())?.values ?? []).filter(item => item.value.toLowerCase().includes(query))
}

function isNewValue(row: Row) {
  if (!usageReady.value || busy.value || duplicateKeys.value || valueWithoutKey.value ||
    (plan.value !== null && plannedFor.value === currentKey.value)) return false
  const key = row.key.trim()
  const value = row.value.trim()
  if (!key || (Object.prototype.hasOwnProperty.call(savedLabels.value, key) && savedLabels.value[key] === value)) return false
  return !(usageByKey.value.get(key)?.values.some(item => item.value === value && item.count > 0) ?? false)
}

function addRow() {
  clearAnnouncement()
  rows.value.push({ key: '', value: '' })
}

function removeRow(i: number) {
  clearAnnouncement()
  rows.value.splice(i, 1)
}

function onKeyInput(row: Row, event: Event) {
  const value = readStringValue(event.target)
  if (value !== undefined) { clearAnnouncement(); row.key = value }
}

function onValueInput(row: Row, event: Event) {
  const value = readStringValue(event.target)
  if (value !== undefined) { clearAnnouncement(); row.value = value }
}

function onConfirmChange(event: Event) {
  if (isRecord(event.target) && typeof event.target.checked === 'boolean') confirmMove.value = event.target.checked
}

function onFailure(e: unknown, submittedKey: string, action: 'preview' | 'apply') {
  const err = requestError(e)
  if (err.code === 'LABELS_CHANGED') {
    // Someone else changed the labels after this plan: it is stale, preview again.
    plan.value = null
    plannedFor.value = ''
  } else if (isLabelPlanResult(err.details)) {
    plan.value = err.details
    plannedFor.value = submittedKey
  } else {
    plan.value = null
    plannedFor.value = ''
  }
  error.value = err.message
  announce(`${action === 'apply' ? 'Labels were not saved' : 'Label preview failed'}: ${err.message}`)
}

async function preview() {
  if (busy.value) return
  clearAnnouncement()
  if (valueWithoutKey.value) {
    plan.value = null
    plannedFor.value = ''
    error.value = 'A label value must have a key. Complete or remove the row.'
    announce(error.value)
    return
  }
  if (duplicateKeys.value) {
    plan.value = null
    plannedFor.value = ''
    error.value = 'Each label key may appear only once.'
    announce(error.value)
    return
  }
  busy.value = true
  error.value = ''
  plan.value = null
  plannedFor.value = ''
  const tenantId = props.tenantId
  const epoch = generation
  const request = ++requestSequence
  const submitted = { ...current.value }
  const submittedKey = currentKey.value
  try {
    const result = await PlanTenantLabels(tenantId, submitted)
    if (!isCurrent(tenantId, epoch, request)) return
    if (!isLabelPlanResult(result)) throw new Error('Invalid label preview response.')
    plan.value = result
    plannedFor.value = submittedKey
    confirmMove.value = false
    const stale = submittedKey !== currentKey.value || valueWithoutKey.value || duplicateKeys.value
    announce(labelPreviewStatus(result) + (stale ? ' Labels changed while previewing. Preview again before applying.' : ''))
  } catch (e) {
    if (isCurrent(tenantId, epoch, request)) onFailure(e, submittedKey, 'preview')
  } finally {
    if (isCurrent(tenantId, epoch, request)) busy.value = false
  }
}

async function apply() {
  if (!canApply.value) return
  clearAnnouncement()
  const tenantId = props.tenantId
  const epoch = generation
  const request = ++requestSequence
  const submitted = { ...current.value }
  const submittedKey = currentKey.value
  const submittedRows = JSON.stringify(rows.value)
  const confirm = confirmMove.value
  busy.value = true
  error.value = ''
  try {
    const res = await ApplyTenantLabels(tenantId, submitted, confirm)
    if (!isCurrent(tenantId, epoch, request)) return
    if (!isLabelPlanResult(res)) throw new Error('Invalid label apply response.')
    const unchanged = JSON.stringify(rows.value) === submittedRows
    savedLabels.value = { ...res.labels }
    usageReady.value = false
    if (unchanged) rows.value = rowsFor(res.labels)
    plan.value = null
    plannedFor.value = ''
    confirmMove.value = false
    emit('updated', res.labels)
    window.$toast.success(unchanged ? 'Labels updated' : 'Labels updated. Preview your remaining edits before applying.')
    try {
      const [u, m] = await Promise.all([GetLabelUsage(), GetTenantTopologies(tenantId)])
      if (!isCurrent(tenantId, epoch, request)) return
      usage.value = u ?? []
      usageReady.value = Array.isArray(u)
      memberships.value = m ?? []
      emit('memberships', memberships.value)
      announce(unchanged ? 'Labels saved.' : 'Labels saved. Additional edits still need a preview.')
    } catch (e) {
      if (isCurrent(tenantId, epoch, request)) {
        error.value = `Labels were saved, but refreshing their usage and membership failed: ${requestError(e).message}`
        announce(error.value)
      }
    }
  } catch (e) {
    if (isCurrent(tenantId, epoch, request)) onFailure(e, submittedKey, 'apply')
  } finally {
    if (isCurrent(tenantId, epoch, request)) busy.value = false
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
    <StatusAnnouncement :message="announcement" />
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
          @input="onKeyInput(r, $event)" @change="onKeyInput(r, $event)">
          <ui5-suggestion-item v-for="u in keysFor(r.key)" :key="u.key" :text="u.key" />
        </ui5-input>
        <ui5-text>=</ui5-text>
        <ui5-input :value="r.value" placeholder="value" show-suggestions
          @input="onValueInput(r, $event)" @change="onValueInput(r, $event)">
          <ui5-suggestion-item v-for="v in valuesFor(r.key, r.value)" :key="v.value" :text="v.value" :additional-text="`${v.count}`" />
        </ui5-input>
        <ui5-button icon="decline" design="Transparent" tooltip="Remove" @click="removeRow(i)" />
        <ui5-text v-if="isNewValue(r)" class="new-value-hint">
          New value suggested by loaded usage. Preview checks the current state.
        </ui5-text>
      </div>
      <div class="actions">
        <ui5-button icon="add" design="Transparent" @click="addRow">Add label</ui5-button>
        <ui5-button :disabled="busy" @click="preview">Preview</ui5-button>
        <ui5-button design="Emphasized" :disabled="!canApply" @click="apply">Apply</ui5-button>
      </div>

      <ui5-message-strip v-if="error" design="Negative" hide-close-button>{{ error }}</ui5-message-strip>
      <ui5-message-strip v-if="previewStale" design="Warning" hide-close-button>
        <template v-if="valueWithoutKey">A label value must have a key. Complete or remove the row, then preview again before applying.</template>
        <template v-else-if="duplicateKeys">Each label key may appear only once. Resolve duplicate keys, then preview again before applying.</template>
        <template v-else>Labels changed after the preview. Preview again before applying.</template>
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
          @change="onConfirmChange" />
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
.label-row { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto; align-items: center; gap: 0.5rem; }
.new-value-hint { grid-column: 3 / -1; font-size: 0.8rem; color: var(--sapContent_LabelColor); }
.actions { display: flex; gap: 0.5rem; }
.change { display: flex; gap: 0.5rem; align-items: center; font-size: 0.85rem; }
.execution-changes { display: flex; flex-direction: column; gap: 0.5rem; }
.memberships { display: flex; flex-direction: column; gap: 0.25rem; margin-top: 0.5rem; }
</style>
