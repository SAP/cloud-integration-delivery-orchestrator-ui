<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import '@ui5/webcomponents/dist/Dialog.js'
import '@ui5/webcomponents/dist/TextArea.js'
import '@ui5/webcomponents/dist/Toolbar.js'
import '@ui5/webcomponents/dist/ToolbarButton.js'
import '@ui5/webcomponents/dist/MessageStrip.js'
import '@ui5/webcomponents/dist/Text.js'
import '@ui5/webcomponents/dist/Tag.js'
import TopologyPlanPanel from '@/components/TopologyPlanPanel.vue'
import { CreateTopologyYaml, UpdateTopologyYaml } from '@/service/api'
import type { HttpError } from '@/service/http'
import type { TopologyPreview } from '@/service/model'

// Without topologyId the dialog creates a topology; with topologyId it writes
// a new revision of that topology. Either way the YAML holds one document.
const props = defineProps<{
  open: boolean
  topologyId?: number
  baseRevision?: number
  initialYaml?: string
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
const previewedYaml = ref<string | null>(null)

watch(() => props.open, open => {
  if (!open) return
  yaml.value = props.initialYaml ?? ''
  preview.value = null
  error.value = ''
  previewedYaml.value = null
})

const isUpdate = computed(() => !!props.topologyId)
const canApply = computed(() =>
  !busy.value &&
  previewedYaml.value === yaml.value &&
  preview.value !== null &&
  preview.value.violations.length === 0,
)

async function submit(dryRun: boolean) {
  if (!yaml.value.trim()) {
    error.value = 'Paste or upload a YAML document first.'
    return
  }
  busy.value = true
  error.value = ''
  try {
    const result = isUpdate.value
      ? (await UpdateTopologyYaml(props.topologyId!, props.baseRevision!, yaml.value, dryRun)).result
      : (await CreateTopologyYaml(yaml.value, dryRun)).result
    preview.value = result
    if (dryRun) {
      previewedYaml.value = yaml.value
    } else {
      emit('applied', result)
      emit('close')
    }
  } catch (e) {
    const err = e as HttpError
    previewedYaml.value = null
    if (err.status === 409 && err.data?.code === 'TOPOLOGY_REVISION_CONFLICT') {
      preview.value = null
      error.value = 'The topology has been modified by someone else. The latest revision was loaded; your YAML is kept — preview again before applying.'
      emit('conflict')
      return
    }
    const details = err.data?.errors
    preview.value = details && typeof details === 'object' && !Array.isArray(details)
      ? details as TopologyPreview
      : null
    error.value = err.message
  } finally {
    busy.value = false
  }
}

async function onFile(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0]
  if (file) yaml.value = await file.text()
}
</script>

<template>
  <ui5-dialog
    :header-text="isUpdate ? 'Import YAML as a new revision' : 'Import topology YAML'"
    :open="open"
    style="width: 70%; min-width: 720px;"
    @close="emit('close')"
  >
    <div class="body">
      <div class="row">
        <input type="file" accept=".yaml,.yml,text/yaml" @change="onFile" />
        <ui5-text class="hint">
          {{ isUpdate ? 'One document; applying writes a new revision.' : 'One document; applying creates the topology.' }}
        </ui5-text>
      </div>
      <ui5-textarea
        :value="yaml"
        rows="14"
        class="yaml"
        placeholder="schemaVersion: 1&#10;kind: DeliveryTopology&#10;name: ..."
        @input="yaml = ($event.target as HTMLTextAreaElement).value"
      />
      <ui5-message-strip v-if="error" design="Negative" hide-close-button>{{ error }}</ui5-message-strip>
      <ui5-message-strip v-if="previewedYaml !== null && previewedYaml !== yaml" design="Warning" hide-close-button>
        The YAML changed after the preview. Preview again before applying.
      </ui5-message-strip>

      <div v-if="preview" class="result">
        <div class="row">
          <ui5-text class="name">{{ preview.name || 'document' }}</ui5-text>
          <ui5-tag v-if="preview.violations.length" design="Negative">invalid</ui5-tag>
          <ui5-tag v-else-if="isUpdate && !preview.changed" design="Neutral">no change</ui5-tag>
          <ui5-tag v-else design="Positive">valid</ui5-tag>
          <ui5-tag v-if="preview.revision" design="Information">revision {{ preview.revision }}</ui5-tag>
        </div>
        <TopologyPlanPanel
          :plan="preview.plan"
          :rejections="preview.rejections"
          :violations="preview.violations"
          :warnings="preview.warnings"
          :changes="isUpdate ? preview.changes : []"
        />
      </div>
    </div>
    <ui5-toolbar slot="footer">
      <ui5-toolbar-button text="Preview" :disabled="busy" @click="submit(true)" />
      <ui5-toolbar-button design="Emphasized" text="Apply" :disabled="!canApply" @click="submit(false)" />
      <ui5-toolbar-button design="Transparent" text="Cancel" :disabled="busy" @click="emit('close')" />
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
