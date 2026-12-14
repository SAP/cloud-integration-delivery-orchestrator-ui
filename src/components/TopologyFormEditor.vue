<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import '@ui5/webcomponents/dist/Dialog.js'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/BusyIndicator.js'
import '@ui5/webcomponents/dist/CheckBox.js'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/Label.js'
import '@ui5/webcomponents/dist/MessageStrip.js'
import '@ui5/webcomponents/dist/Option.js'
import '@ui5/webcomponents/dist/Select.js'
import '@ui5/webcomponents/dist/SuggestionItem.js'
import '@ui5/webcomponents/dist/Tag.js'
import '@ui5/webcomponents/dist/Text.js'
import '@ui5/webcomponents/dist/Toolbar.js'
import '@ui5/webcomponents/dist/ToolbarButton.js'
import '@ui5/webcomponents-icons/dist/add.js'
import '@ui5/webcomponents-icons/dist/decline.js'
import '@ui5/webcomponents-icons/dist/delete.js'
import ResolvedTopologyPanel from '@/components/ResolvedTopologyPanel.vue'
import TopologyGraph from '@/components/TopologyGraph.vue'
import { CreateTopologyDocument, UpdateTopologyDocument } from '@/service/api'
import { isRecord, isTopologyPreview, readStringValue, requestError } from '@/service/topologyGuards'
import type {
  CpiTenant,
  LabelUsage,
  Threshold,
  TopologyDocStage,
  TopologyDocument,
  TopologyPreview,
  TransportMode,
} from '@/service/model'

interface SelectorRow {
  key: string
  value: string
}

interface StageDraft {
  uid: number
  name: string
  upstream: string
  tenants: string[]
  selector: SelectorRow[]
  exclude: string[]
  requireApproval: boolean
  threshold: Threshold
  n: number
}

const props = defineProps<{
  open: boolean
  topologyId?: number
  baseRevision?: number
  initialDocument?: TopologyDocument | null
  tenants: CpiTenant[]
  labelUsage: LabelUsage[]
  conflictReloading?: boolean
  conflictError?: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'applied', result: TopologyPreview): void
  (e: 'conflict'): void
}>()

const isUpdate = computed(() => props.topologyId !== undefined)

let nextUid = 1
const name = ref('')
const description = ref('')
const transportMode = ref<TransportMode>('TMS')
const stages = ref<StageDraft[]>([])

const preview = ref<TopologyPreview | null>(null)
const previewLoading = ref(false)
const applyLoading = ref(false)
const error = ref('')
const conflict = ref(false)
const previewedFor = ref('')

let previewSeq = 0
let debounceTimer: ReturnType<typeof setTimeout> | null = null
let alive = true

function clearDebounce() {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
}

function makeEmptyStage(upstream = ''): StageDraft {
  return {
    uid: nextUid++,
    name: '',
    upstream,
    tenants: [],
    selector: [],
    exclude: [],
    requireApproval: false,
    threshold: 'ALL',
    n: 1,
  }
}

function stageFromDoc(s: TopologyDocStage): StageDraft {
  return {
    uid: nextUid++,
    name: s.name || '',
    upstream: s.upstream || '',
    tenants: [...(s.members?.tenants ?? [])],
    selector: Object.entries(s.members?.selector ?? {}).map(([key, value]) => ({ key, value })),
    exclude: [...(s.members?.exclude ?? [])],
    requireApproval: Boolean(s.entry?.requireApproval),
    threshold: s.exit?.threshold ?? 'ALL',
    n: s.exit?.n ?? 1,
  }
}

function initFromProps() {
  clearDebounce()
  previewSeq++
  preview.value = null
  previewedFor.value = ''
  error.value = ''
  conflict.value = false
  previewLoading.value = false
  applyLoading.value = false

  const doc = props.initialDocument
  if (doc) {
    name.value = doc.name || ''
    description.value = doc.description || ''
    transportMode.value = doc.transportMode || 'TMS'
    stages.value = doc.stages.length > 0 ? doc.stages.map(stageFromDoc) : [makeEmptyStage('')]
  } else {
    name.value = ''
    description.value = ''
    transportMode.value = 'TMS'
    stages.value = [
      { ...makeEmptyStage(''), name: 'source' },
      { ...makeEmptyStage('source'), name: 'prod' },
    ]
  }
}

const tenantNames = computed(() =>
  [...props.tenants].map(t => t.Name).sort((a, b) => a.localeCompare(b)),
)

const labelKeys = computed(() =>
  props.labelUsage.map(u => u.key).sort((a, b) => a.localeCompare(b)),
)

function keySuggestions(input: string): string[] {
  const q = input.trim().toLowerCase()
  if (!q) return labelKeys.value
  return labelKeys.value.filter(k => k.toLowerCase().includes(q))
}

function valueSuggestions(key: string): string[] {
  const entry = props.labelUsage.find(u => u.key === key)
  if (!entry) return []
  return entry.values.map(v => v.value).sort((a, b) => a.localeCompare(b))
}

// Live selector match count and names using exact AND equality matching
// (mirrors pkg/resource.MatchSelector).
function selectorMatches(rows: SelectorRow[]): string[] {
  const active = rows.filter(r => r.key.trim() !== '')
  if (active.length === 0) return []
  const matched: string[] = []
  for (const t of props.tenants) {
    const labels = t.Labels ?? {}
    let ok = true
    for (const pair of active) {
      if (!(pair.key in labels) || labels[pair.key] !== pair.value) {
        ok = false
        break
      }
    }
    if (ok) matched.push(t.Name)
  }
  return matched.sort((a, b) => a.localeCompare(b))
}

function buildDocument(): TopologyDocument {
  return {
    schemaVersion: 1,
    kind: 'DeliveryTopology',
    name: name.value.trim(),
    ...(description.value.trim() ? { description: description.value.trim() } : {}),
    transportMode: transportMode.value,
    stages: stages.value.map(s => {
      const isSource = !s.upstream
      const members: TopologyDocStage['members'] = {}
      if (s.tenants.length > 0) members.tenants = [...s.tenants]
      if (!isSource) {
        const sel: Record<string, string> = {}
        for (const pair of s.selector) {
          if (pair.key.trim() !== '') {
            sel[pair.key.trim()] = pair.value
          }
        }
        if (Object.keys(sel).length > 0) members.selector = sel
        if (s.exclude.length > 0) members.exclude = [...s.exclude]
      }
      const stage: TopologyDocStage = {
        name: s.name.trim(),
        ...(s.upstream ? { upstream: s.upstream } : {}),
        members,
      }
      if (!isSource) {
        if (s.requireApproval) {
          stage.entry = { requireApproval: true }
        }
        if (s.threshold === 'AT_LEAST_N') {
          stage.exit = { threshold: 'AT_LEAST_N', n: Number(s.n) || 1 }
        } else if (s.threshold !== 'ALL') {
          stage.exit = { threshold: s.threshold }
        }
      }
      return stage
    }),
  }
}

const draftDoc = computed<TopologyDocument>(() => buildDocument())
const draftSignature = computed(() => JSON.stringify(draftDoc.value))

const isPreviewFresh = computed(
  () => preview.value !== null && previewedFor.value === draftSignature.value,
)

const canApply = computed(() => {
  if (applyLoading.value || previewLoading.value || props.conflictReloading || conflict.value) return false
  if (!isPreviewFresh.value || !preview.value) return false
  if (preview.value.violations.length > 0) return false
  if (isUpdate.value && !preview.value.changed) return false
  return true
})

async function runDryRun(sig: string, doc: TopologyDocument) {
  if (!props.open || !alive) return
  if (isUpdate.value && (!props.topologyId || !props.baseRevision)) return
  const seq = ++previewSeq
  previewLoading.value = true
  if (!conflict.value) error.value = ''
  try {
    const res = isUpdate.value
      ? await UpdateTopologyDocument(props.topologyId!, props.baseRevision!, doc, true)
      : await CreateTopologyDocument(doc, true)
    if (!alive || !props.open || previewSeq !== seq) return
    if (!isTopologyPreview(res?.result)) throw new Error('Invalid preview response.')
    preview.value = res.result
    previewedFor.value = sig
  } catch (e) {
    if (!alive || !props.open || previewSeq !== seq) return
    const err = requestError(e)
    if (err.status === 409 && err.code === 'TOPOLOGY_REVISION_CONFLICT') {
      conflict.value = true
      error.value = 'Topology has been modified by someone else. Reloading latest revision…'
      emit('conflict')
      return
    }
    if (isTopologyPreview(err.details)) {
      preview.value = err.details
      previewedFor.value = sig
    }
    error.value = err.message
  } finally {
    if (alive && previewSeq === seq) previewLoading.value = false
  }
}

function scheduleDryRun() {
  clearDebounce()
  if (!props.open || props.conflictReloading) return
  const sig = draftSignature.value
  const doc = draftDoc.value
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    void runDryRun(sig, doc)
  }, 300)
}

watch(
  () => props.open,
  open => {
    if (open) {
      initFromProps()
      scheduleDryRun()
    } else {
      clearDebounce()
      previewSeq++
    }
  },
  { immediate: true },
)

watch(draftSignature, () => {
  if (!props.open) return
  scheduleDryRun()
})

// After a 409 the parent reloads the latest revision. The draft is still based on the
// old one, so the conflict stays until the user keeps or discards their edits; applying
// silently against the new baseRevision would revert the other user's changes.
watch(
  () => props.baseRevision,
  (next, prev) => {
    if (props.open && isUpdate.value && next && next !== prev) {
      if (conflict.value) {
        error.value = `Topology has been modified by someone else (now revision ${next}). Your edits are based on an older revision: review the changes against the latest revision, then keep your edits or discard them.`
      }
      scheduleDryRun()
    }
  },
)

function keepMyEdits() {
  conflict.value = false
  error.value = ''
  scheduleDryRun()
}

function discardMyEdits() {
  initFromProps()
  scheduleDryRun()
}

onBeforeUnmount(() => {
  alive = false
  clearDebounce()
  previewSeq++
})

async function onApply() {
  if (!canApply.value) return
  applyLoading.value = true
  error.value = ''
  const doc = draftDoc.value
  try {
    const res = isUpdate.value
      ? await UpdateTopologyDocument(props.topologyId!, props.baseRevision!, doc, false)
      : await CreateTopologyDocument(doc, false)
    if (!alive) return
    if (!isTopologyPreview(res?.result)) throw new Error('Invalid apply response.')
    emit('applied', res.result)
    emit('close')
  } catch (e) {
    if (!alive) return
    const err = requestError(e)
    if (err.status === 409 && err.code === 'TOPOLOGY_REVISION_CONFLICT') {
      conflict.value = true
      error.value = 'Topology has been modified by someone else (revision conflict). Review the latest revision before applying.'
      emit('conflict')
      return
    }
    if (isTopologyPreview(err.details)) {
      preview.value = err.details
      previewedFor.value = draftSignature.value
    }
    error.value = err.message
  } finally {
    if (alive) applyLoading.value = false
  }
}

// ── Stage editing helpers ──────────────────────────────────────────────────

function addStage() {
  const defaultUp = stages.value.find(s => s.name.trim())?.name.trim() ?? ''
  stages.value.push(makeEmptyStage(defaultUp))
}

function removeStage(uid: number) {
  const removed = stages.value.find(s => s.uid === uid)
  stages.value = stages.value.filter(s => s.uid !== uid)
  if (removed?.name) {
    for (const s of stages.value) {
      if (s.upstream === removed.name) s.upstream = ''
    }
  }
}

function upstreamOptions(stage: StageDraft): string[] {
  return stages.value
    .filter(s => s.uid !== stage.uid && s.name.trim() !== '')
    .map(s => s.name.trim())
}

function onModeChange(event: Event) {
  if (!('detail' in event) || !isRecord(event.detail)) return
  const v = readStringValue(event.detail.selectedOption)
  if (v === 'TMS' || v === 'DIRECT') transportMode.value = v
}

function onUpstreamChange(stage: StageDraft, event: Event) {
  if (!('detail' in event) || !isRecord(event.detail)) return
  const v = readStringValue(event.detail.selectedOption) ?? ''
  stage.upstream = v
  if (!v && stage.tenants.length > 1) {
    stage.tenants = stage.tenants.slice(0, 1)
  }
}

function onSourceTenantChange(stage: StageDraft, event: Event) {
  if (!('detail' in event) || !isRecord(event.detail)) return
  const v = readStringValue(event.detail.selectedOption) ?? ''
  stage.tenants = v ? [v] : []
}

function onAddTenant(list: string[], event: Event) {
  if (!('detail' in event) || !isRecord(event.detail)) return
  const v = readStringValue(event.detail.selectedOption) ?? ''
  if (v && !list.includes(v)) list.push(v)
}

function removeFromList(list: string[], nameToRemove: string) {
  const idx = list.indexOf(nameToRemove)
  if (idx >= 0) list.splice(idx, 1)
}

function addSelectorRow(stage: StageDraft) {
  stage.selector.push({ key: '', value: '' })
}

function removeSelectorRow(stage: StageDraft, idx: number) {
  stage.selector.splice(idx, 1)
}

function onApprovalChange(stage: StageDraft, event: Event) {
  if (isRecord(event.target) && typeof event.target.checked === 'boolean') {
    stage.requireApproval = event.target.checked
  }
}

function onThresholdChange(stage: StageDraft, event: Event) {
  if (!('detail' in event) || !isRecord(event.detail)) return
  const v = readStringValue(event.detail.selectedOption)
  if (v === 'ALL' || v === 'ANY' || v === 'AT_LEAST_N') {
    stage.threshold = v
  }
}

function onNInput(stage: StageDraft, event: Event) {
  const raw = readStringValue(event.target)
  const parsed = Number(raw)
  stage.n = Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 1
}

function onTextInput(setter: (v: string) => void, event: Event) {
  const v = readStringValue(event.target)
  if (v !== undefined) setter(v)
}

function onBeforeClose(event: Event) {
  if (applyLoading.value) {
    event.preventDefault()
    return
  }
  emit('close')
}
</script>

<template>
  <ui5-dialog
    :open="open"
    :header-text="isUpdate ? `Edit Topology (base rev ${baseRevision ?? '?'})` : 'Create Delivery Topology'"
    style="width: 72rem; max-width: 95vw;"
    @before-close="onBeforeClose"
  >
    <div class="editor-grid">
      <!-- Left: Form -->
      <div class="form-pane">
        <div class="field-row">
          <div class="field" style="flex: 2;">
            <ui5-label required>Name</ui5-label>
            <ui5-input
              :value="name"
              placeholder="e.g. commerce-production"
              style="width: 100%;"
              @input="onTextInput(v => { name = v }, $event)"
            />
          </div>
          <div class="field" style="flex: 1;">
            <ui5-label required>Transport Mode</ui5-label>
            <ui5-select style="width: 100%;" @change="onModeChange">
              <ui5-option value="TMS" :selected="transportMode === 'TMS'">TMS</ui5-option>
              <ui5-option value="DIRECT" :selected="transportMode === 'DIRECT'">DIRECT</ui5-option>
            </ui5-select>
          </div>
        </div>

        <div class="field">
          <ui5-label>Description</ui5-label>
          <ui5-input
            :value="description"
            placeholder="Optional description"
            style="width: 100%;"
            @input="onTextInput(v => { description = v }, $event)"
          />
        </div>

        <div class="stages-header">
          <strong>Stages ({{ stages.length }})</strong>
          <ui5-button icon="add" design="Transparent" @click="addStage">Add Stage</ui5-button>
        </div>

        <div v-for="(stage, sIdx) in stages" :key="stage.uid" class="stage-box">
          <div class="stage-top">
            <div class="field" style="flex: 1;">
              <ui5-label required>Stage Name</ui5-label>
              <ui5-input
                :value="stage.name"
                placeholder="e.g. prod"
                style="width: 100%;"
                @input="onTextInput(v => { stage.name = v }, $event)"
              />
            </div>
            <div class="field" style="flex: 1;">
              <ui5-label>Upstream</ui5-label>
              <ui5-select style="width: 100%;" @change="onUpstreamChange(stage, $event)">
                <ui5-option value="" :selected="!stage.upstream">(None — Source stage)</ui5-option>
                <ui5-option
                  v-for="opt in upstreamOptions(stage)"
                  :key="opt"
                  :value="opt"
                  :selected="stage.upstream === opt"
                >
                  {{ opt }}
                </ui5-option>
              </ui5-select>
            </div>
            <ui5-button
              v-if="stages.length > 1"
              icon="delete"
              design="Transparent"
              tooltip="Remove stage"
              style="align-self: flex-end;"
              @click="removeStage(stage.uid)"
            />
          </div>

          <!-- Source stage: single tenant -->
          <div v-if="!stage.upstream" class="field">
            <ui5-label required>Source Tenant</ui5-label>
            <ui5-select style="width: 100%;" @change="onSourceTenantChange(stage, $event)">
              <ui5-option value="" :selected="stage.tenants.length === 0">-- Select source tenant --</ui5-option>
              <ui5-option
                v-for="tName in tenantNames"
                :key="tName"
                :value="tName"
                :selected="stage.tenants[0] === tName"
              >
                {{ tName }}
              </ui5-option>
            </ui5-select>
          </div>

          <!-- Non-source stage: tenants + selector + exclude + gates -->
          <template v-else>
            <div class="field">
              <ui5-label>Explicit Tenants</ui5-label>
              <div class="chip-picker">
                <ui5-select style="min-width: 14rem;" @change="onAddTenant(stage.tenants, $event)">
                  <ui5-option value="" selected>+ Add tenant…</ui5-option>
                  <ui5-option
                    v-for="tName in tenantNames.filter(t => !stage.tenants.includes(t))"
                    :key="tName"
                    :value="tName"
                  >
                    {{ tName }}
                  </ui5-option>
                </ui5-select>
                <div class="chips">
                  <span v-for="tName in stage.tenants" :key="tName" class="chip">
                    <ui5-tag design="Information">{{ tName }}</ui5-tag>
                    <ui5-button
                      icon="decline"
                      design="Transparent"
                      tooltip="Remove tenant"
                      @click="removeFromList(stage.tenants, tName)"
                    />
                  </span>
                </div>
              </div>
            </div>

            <div class="field">
              <div class="selector-head">
                <ui5-label>Label Selector (AND)</ui5-label>
                <ui5-button icon="add" design="Transparent" @click="addSelectorRow(stage)">Add Label</ui5-button>
              </div>
              <div v-for="(pair, pIdx) in stage.selector" :key="pIdx" class="selector-row">
                <ui5-input
                  :value="pair.key"
                  placeholder="key (e.g. env)"
                  show-suggestions
                  style="flex: 1;"
                  @input="onTextInput(v => { pair.key = v }, $event)"
                >
                  <ui5-suggestion-item v-for="k in keySuggestions(pair.key)" :key="k" :text="k" />
                </ui5-input>
                <span class="eq">=</span>
                <ui5-input
                  :value="pair.value"
                  placeholder="value (e.g. production)"
                  show-suggestions
                  style="flex: 1;"
                  @input="onTextInput(v => { pair.value = v }, $event)"
                >
                  <ui5-suggestion-item v-for="val in valueSuggestions(pair.key)" :key="val" :text="val" />
                </ui5-input>
                <ui5-button
                  icon="decline"
                  design="Transparent"
                  tooltip="Remove selector label"
                  @click="removeSelectorRow(stage, pIdx)"
                />
              </div>
              <div v-if="stage.selector.some(r => r.key.trim() !== '')" class="selector-match-info">
                <template v-if="selectorMatches(stage.selector).length > 0">
                  Matches {{ selectorMatches(stage.selector).length }}
                  {{ selectorMatches(stage.selector).length === 1 ? 'tenant' : 'tenants' }}:
                  <strong>{{ selectorMatches(stage.selector).join(', ') }}</strong>
                </template>
                <template v-else>
                  Matches 0 tenants
                </template>
              </div>
            </div>

            <div class="field">
              <ui5-label>Exclude Tenants</ui5-label>
              <div class="chip-picker">
                <ui5-select style="min-width: 14rem;" @change="onAddTenant(stage.exclude, $event)">
                  <ui5-option value="" selected>+ Exclude tenant…</ui5-option>
                  <ui5-option
                    v-for="tName in tenantNames.filter(t => !stage.exclude.includes(t))"
                    :key="tName"
                    :value="tName"
                  >
                    {{ tName }}
                  </ui5-option>
                </ui5-select>
                <div class="chips">
                  <span v-for="tName in stage.exclude" :key="tName" class="chip">
                    <ui5-tag design="Neutral">{{ tName }}</ui5-tag>
                    <ui5-button
                      icon="decline"
                      design="Transparent"
                      tooltip="Remove excluded tenant"
                      @click="removeFromList(stage.exclude, tName)"
                    />
                  </span>
                </div>
              </div>
            </div>

            <div class="gate-row">
              <ui5-checkbox
                :checked="stage.requireApproval"
                text="Entry: require approval"
                @change="onApprovalChange(stage, $event)"
              />
              <div class="field" style="min-width: 10rem;">
                <ui5-label>Exit Threshold</ui5-label>
                <ui5-select :data-stage-idx="sIdx" @change="onThresholdChange(stage, $event)">
                  <ui5-option value="ALL" :selected="stage.threshold === 'ALL'">ALL</ui5-option>
                  <ui5-option value="ANY" :selected="stage.threshold === 'ANY'">ANY</ui5-option>
                  <ui5-option value="AT_LEAST_N" :selected="stage.threshold === 'AT_LEAST_N'">AT_LEAST_N</ui5-option>
                </ui5-select>
              </div>
              <div v-if="stage.threshold === 'AT_LEAST_N'" class="field" style="width: 6rem;">
                <ui5-label>N</ui5-label>
                <ui5-input
                  type="Number"
                  :value="String(stage.n)"
                  style="width: 100%;"
                  @input="onNInput(stage, $event)"
                />
              </div>
            </div>
          </template>
        </div>
      </div>

      <!-- Right: Live Dry-Run Preview & Graph -->
      <div class="preview-pane">
        <div class="preview-head">
          <strong>Live Preview (dryRun)</strong>
          <ui5-busy-indicator v-if="previewLoading || conflictReloading" active size="Small" />
          <template v-else-if="preview">
            <ui5-tag v-if="preview.violations.length" design="Negative">has errors</ui5-tag>
            <ui5-tag v-else-if="isUpdate && !preview.changed" design="Neutral">no change</ui5-tag>
            <ui5-tag v-else design="Positive">valid</ui5-tag>
            <ui5-tag v-if="preview.revision" design="Information">rev {{ preview.revision }}</ui5-tag>
            <ui5-tag v-if="isUpdate && preview.referencedRuleCount !== undefined" design="Neutral">
              {{ preview.referencedRuleCount }} {{ preview.referencedRuleCount === 1 ? 'rule' : 'rules' }} referencing
            </ui5-tag>
          </template>
        </div>

        <ui5-message-strip v-if="conflictError" design="Negative" hide-close-button>
          {{ conflictError }}
        </ui5-message-strip>
        <ui5-message-strip v-else-if="error" :design="conflict ? 'Critical' : 'Negative'" hide-close-button>
          {{ error }}
        </ui5-message-strip>
        <div v-if="conflict && !conflictReloading && !conflictError" class="conflict-actions">
          <ui5-button class="keep-edits-btn" design="Default" @click="keepMyEdits">Keep my edits</ui5-button>
          <ui5-button class="discard-edits-btn" design="Transparent" @click="discardMyEdits">Discard my edits and load latest</ui5-button>
        </div>

        <TopologyGraph
          :resolved-topology="preview?.resolvedTopology ?? null"
          :document="draftDoc"
          height="210px"
        />

        <ResolvedTopologyPanel
          v-if="preview"
          :resolved-topology="preview.resolvedTopology"
          :violations="preview.violations"
          :rejections="preview.rejections"
          :warnings="preview.warnings"
          :changes="preview.changes"
        />
      </div>
    </div>

    <!-- Native UI5 Web Component slot, not Vue's deprecated slot syntax. -->
    <!-- eslint-disable-next-line vue/no-deprecated-slot-attribute -->
    <ui5-toolbar slot="footer">
      <ui5-toolbar-button
        design="Emphasized"
        :text="applyLoading ? 'Applying…' : 'Apply'"
        :disabled="!canApply"
        @click="onApply"
      />
      <ui5-toolbar-button
        design="Transparent"
        text="Cancel"
        :disabled="applyLoading"
        @click="emit('close')"
      />
    </ui5-toolbar>
  </ui5-dialog>
</template>

<style scoped>
.editor-grid {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 1rem;
  max-height: 72vh;
  overflow: hidden;
}
.form-pane,
.preview-pane {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  overflow-y: auto;
  padding-right: 0.25rem;
}
.conflict-actions {
  display: flex;
  gap: 0.5rem;
}
.field-row {
  display: flex;
  gap: 0.75rem;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.stages-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--sapList_BorderColor, #ddd);
  padding-top: 0.5rem;
}
.stage-box {
  border: 1px solid var(--sapList_BorderColor, #ddd);
  border-radius: 6px;
  padding: 0.65rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}
.stage-top {
  display: flex;
  gap: 0.5rem;
  align-items: flex-end;
}
.chip-picker {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 0.1rem;
}
.selector-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.selector-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}
.eq {
  color: var(--sapContent_LabelColor);
}
.selector-match-info {
  font-size: 0.8rem;
  color: var(--sapContent_LabelColor);
}
.gate-row {
  display: flex;
  align-items: flex-end;
  gap: 1rem;
  flex-wrap: wrap;
}
.preview-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
</style>
