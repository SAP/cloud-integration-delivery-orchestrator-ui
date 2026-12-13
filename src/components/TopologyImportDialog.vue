<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import '@ui5/webcomponents/dist/Dialog.js'
import '@ui5/webcomponents/dist/TextArea.js'
import '@ui5/webcomponents/dist/Toolbar.js'
import '@ui5/webcomponents/dist/ToolbarButton.js'
import '@ui5/webcomponents/dist/MessageStrip.js'
import '@ui5/webcomponents/dist/Text.js'
import '@ui5/webcomponents/dist/Tag.js'
import ResolvedTopologyPanel from '@/components/ResolvedTopologyPanel.vue'
import { CreateTopologyYaml, UpdateTopologyYaml } from '@/service/api'
import { isTopologyPreview, readStringValue, requestError } from '@/service/topologyGuards'
import type { TopologyPreview } from '@/service/model'
import StatusAnnouncement from './StatusAnnouncement.vue'
import { useStatusAnnouncement } from '@/composables/useStatusAnnouncement'
import { topologyPreviewStatus } from '@/service/topologyStatus'

// Without topologyId the dialog creates a topology; with topologyId it writes
// a new revision of that topology. Either way the YAML holds one document.
const props = defineProps<{
  open: boolean
  topologyId?: number
  baseRevision?: number
  initialYaml?: string
  conflictReloading?: boolean
  conflictError?: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'applied', result: TopologyPreview): void
  (e: 'conflict'): void
}>()

const yaml = ref('')
const preview = ref<TopologyPreview | null>(null)
const error = ref('')
const busy = ref(false)
const conflictPending = ref(false)
const previewedYaml = ref<string | null>(null)
const fileInputId = useId()
const { announcement, announce, clearAnnouncement } = useStatusAnnouncement()
let generation = 0
let requestSequence = 0
let fileSequence = 0

function invalidate() {
  requestSequence++
  busy.value = false
  preview.value = null
  previewedYaml.value = null
}

watch([() => props.open, () => props.topologyId], () => {
  clearAnnouncement()
  generation++
  fileSequence++
  invalidate()
  conflictPending.value = false
  error.value = ''
  if (props.open) yaml.value = props.initialYaml ?? ''
}, { immediate: true })
watch(() => props.baseRevision, (next, prev) => {
  invalidate()
  if (props.open && conflictPending.value && next !== undefined && next !== prev) {
    conflictPending.value = false
    error.value = 'The topology has been modified by someone else. The latest revision was loaded; your YAML is kept — preview again before applying.'
    announce('The latest revision was loaded. Your YAML was kept. Preview again before applying.')
  }
})
watch(() => props.conflictError, (message) => {
  if (!props.open || !message) return
  conflictPending.value = false
  error.value = message
  announce(message)
})
watch(() => props.conflictReloading, (reloading, wasReloading) => {
  if (!props.open || !wasReloading || reloading || !conflictPending.value || props.conflictError) return
  conflictPending.value = false
  error.value = 'The topology has been modified by someone else. The latest revision was loaded; your YAML is kept — preview again before applying.'
  announce('The latest revision was loaded. Your YAML was kept. Preview again before applying.')
})
onBeforeUnmount(() => { generation++; requestSequence++; fileSequence++ })

function close() {
  clearAnnouncement()
  generation++
  fileSequence++
  conflictPending.value = false
  invalidate()
  emit('close')
}

function isCurrent(epoch: number, request: number) {
  return props.open && generation === epoch && requestSequence === request
}

function onYamlInput(event: Event) {
  const value = readStringValue(event.target)
  if (value === undefined) return
  clearAnnouncement()
  fileSequence++
  yaml.value = value
}

const isUpdate = computed(() => props.topologyId !== undefined)
const reloading = computed(() => !!props.conflictReloading)
const validUpdate = computed(() => !isUpdate.value ||
  (Number.isInteger(props.topologyId) && (props.topologyId ?? 0) > 0 && Number.isInteger(props.baseRevision) && (props.baseRevision ?? 0) > 0),
)
const canApply = computed(() =>
  !busy.value && !reloading.value && validUpdate.value &&
  previewedYaml.value === yaml.value &&
  preview.value !== null &&
  preview.value.violations.length === 0,
)

async function submit(dryRun: boolean) {
  if (busy.value || reloading.value || !props.open) return
  clearAnnouncement()
  if (!validUpdate.value) {
    error.value = 'A valid topology ID and base revision are required before previewing an update.'
    announce(error.value)
    return
  }
  if (!dryRun && !canApply.value) return
  const submittedYaml = yaml.value
  const topologyId = props.topologyId
  const baseRevision = props.baseRevision
  if (!submittedYaml.trim()) {
    error.value = 'Paste or upload a YAML document first.'
    announce(error.value)
    return
  }
  const epoch = generation
  const request = ++requestSequence
  conflictPending.value = false
  busy.value = true
  error.value = ''
  if (dryRun) {
    preview.value = null
    previewedYaml.value = null
  }
  try {
    const response = topologyId !== undefined && baseRevision !== undefined
      ? await UpdateTopologyYaml(topologyId, baseRevision, submittedYaml, dryRun)
      : await CreateTopologyYaml(submittedYaml, dryRun)
    if (!isCurrent(epoch, request)) return
    if (!isTopologyPreview(response.result)) throw new Error('Invalid topology preview response.')
    preview.value = response.result
    if (dryRun) {
      previewedYaml.value = submittedYaml
      announce(topologyPreviewStatus(response.result, topologyId !== undefined) +
        (yaml.value !== submittedYaml ? ' YAML changed while previewing. Preview again before applying.' : ''), () => isCurrent(epoch, request))
    } else {
      emit('applied', response.result)
      close()
    }
  } catch (e) {
    if (!isCurrent(epoch, request)) return
    const err = requestError(e)
    previewedYaml.value = null
    if (err.status === 409 && err.code === 'TOPOLOGY_REVISION_CONFLICT') {
      preview.value = null
      conflictPending.value = true
      error.value = 'The topology has been modified by someone else. Loading the latest revision; your YAML is kept.'
      announce('The topology changed. Loading the latest revision. Your YAML was kept.', () => isCurrent(epoch, request))
      emit('conflict')
      return
    }
    preview.value = isTopologyPreview(err.details) ? err.details : null
    if (preview.value) previewedYaml.value = submittedYaml
    error.value = err.message
    announce(`${dryRun ? 'Topology preview failed' : 'Topology was not saved'}: ${err.message}`)
  } finally {
    if (isCurrent(epoch, request)) busy.value = false
  }
}

async function onFile(event: Event) {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  const file = input.files?.[0]
  input.value = '' // Capture the File first, then allow reselecting the same file.
  if (!file) return
  clearAnnouncement()
  const epoch = generation
  const request = ++fileSequence
  error.value = ''
  try {
    const text = await file.text()
    if (props.open && generation === epoch && fileSequence === request) {
      yaml.value = text
      announce(`Loaded ${file.name}. Preview before applying.`)
    }
  } catch (e) {
    if (props.open && generation === epoch && fileSequence === request) {
      error.value = `Unable to read the YAML file: ${requestError(e).message}`
      announce(error.value)
    }
  }
}
</script>

<template>
  <ui5-dialog
    :header-text="isUpdate ? 'Import YAML as a new revision' : 'Import topology YAML'"
    :open="open"
    style="width: 70%; min-width: 720px;"
    @close="close"
  >
    <div class="body">
      <StatusAnnouncement :message="announcement" />
      <div class="row">
        <label :for="fileInputId">Upload YAML</label>
        <input :id="fileInputId" type="file" accept=".yaml,.yml,text/yaml" @change="onFile" />
        <ui5-text class="hint">
          {{ isUpdate ? 'One document; applying writes a new revision.' : 'One document; applying creates the topology.' }}
        </ui5-text>
      </div>
      <ui5-textarea
        :value="yaml"
        rows="14"
        class="yaml"
        placeholder="schemaVersion: 1&#10;kind: DeliveryTopology&#10;name: ..."
        @input="onYamlInput"
      />
      <ui5-message-strip v-if="error" design="Negative" hide-close-button>{{ error }}</ui5-message-strip>
      <ui5-message-strip v-if="previewedYaml !== null && previewedYaml !== yaml" design="Warning" hide-close-button>
        The YAML changed after the preview. Preview again before applying.
      </ui5-message-strip>

      <div v-if="preview" class="result">
        <div class="row">
          <ui5-text class="name">{{ preview.name || 'document' }}</ui5-text>
          <ui5-tag v-if="preview.violations.length" design="Negative">invalid</ui5-tag>
          <ui5-tag v-else-if="previewedYaml !== yaml" design="Critical">stale preview</ui5-tag>
          <ui5-tag v-else-if="isUpdate && !preview.changed" design="Neutral">no change</ui5-tag>
          <ui5-tag v-else design="Positive">valid</ui5-tag>
          <ui5-tag v-if="preview.revision" design="Information">revision {{ preview.revision }}</ui5-tag>
          <ui5-tag v-if="isUpdate && preview.referencedRuleCount !== undefined" design="Neutral">
            {{ preview.referencedRuleCount }} {{ preview.referencedRuleCount === 1 ? 'rule' : 'rules' }} referencing
          </ui5-tag>
        </div>
        <ResolvedTopologyPanel
          :resolved-topology="preview.resolvedTopology"
          :rejections="preview.rejections"
          :violations="preview.violations"
          :warnings="preview.warnings"
          :changes="isUpdate ? preview.changes : []"
        />
      </div>
    </div>
    <!-- Native UI5 Web Component slot, not Vue's deprecated slot syntax. -->
    <!-- eslint-disable-next-line vue/no-deprecated-slot-attribute -->
    <ui5-toolbar slot="footer">
      <ui5-toolbar-button text="Preview" :disabled="busy || reloading" @click="submit(true)" />
      <ui5-toolbar-button design="Emphasized" text="Apply" :disabled="!canApply" @click="submit(false)" />
      <ui5-toolbar-button design="Transparent" text="Cancel" :disabled="busy" @click="close" />
    </ui5-toolbar>
  </ui5-dialog>
</template>

<style scoped>
.body { display: flex; flex-direction: column; gap: 0.75rem; }
.row { display: flex; gap: 0.5rem; align-items: center; }
.hint { font-size: 0.8rem; color: var(--sapContent_LabelColor); }
.yaml { width: 100%; font-family: var(--sapFontMonospaceFamily, monospace); }
.result { border-top: 1px solid var(--sapList_BorderColor, #ddd); padding-top: 0.5rem; display: flex; flex-direction: column; gap: 0.5rem; }
.name { font-weight: bold; }
</style>
