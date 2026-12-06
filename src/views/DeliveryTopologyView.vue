<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { createTwoFilesPatch } from 'diff'
import { Diff2HtmlUI } from 'diff2html/lib-esm/ui/js/diff2html-ui-base'
import 'diff2html/bundles/css/diff2html.min.css'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/Tag.js'
import '@ui5/webcomponents/dist/Text.js'
import '@ui5/webcomponents/dist/Title.js'
import '@ui5/webcomponents/dist/TabContainer.js'
import '@ui5/webcomponents/dist/Tab.js'
import '@ui5/webcomponents/dist/Select.js'
import '@ui5/webcomponents/dist/Option.js'
import '@ui5/webcomponents/dist/BusyIndicator.js'
import '@ui5/webcomponents/dist/Dialog.js'
import '@ui5/webcomponents/dist/Toolbar.js'
import '@ui5/webcomponents/dist/ToolbarButton.js'
import '@ui5/webcomponents-icons/dist/copy.js'
import '@ui5/webcomponents-icons/dist/download.js'
import DataTable from '@/components/DataTable.vue'
import TopologyPlanPanel from '@/components/TopologyPlanPanel.vue'
import TopologyImportDialog from '@/components/TopologyImportDialog.vue'
import { DeleteTopology, ExportTopologyYaml, GetTopologies, GetTopology, GetTopologyRevisions } from '@/service/api'
import type { Column, ToolBar } from '@/service/consts'
import type { TopologyDetail, TopologyRevisionInfo, TopologySummary } from '@/service/model'
import { useAuth } from '@/composables/useAuth'

const { hasScope } = useAuth()
const canManage = computed(() => hasScope('DeliveryRule.Manage'))

const topologies = ref<TopologySummary[]>([])
const loading = ref(false)
const selected = ref<TopologyDetail | null>(null)
const detailLoading = ref(false)
const yamlText = ref('')
const revisions = ref<TopologyRevisionInfo[]>([])
const diffFrom = ref(0)
const diffTo = ref(0)
const diffContainer = ref<HTMLElement | null>(null)

const importOpen = ref(false)
const importForUpdate = ref(false)

const columns: Column[] = [
  { type: 'selection', multiple: false },
  { title: 'Name', key: 'name', resizable: true },
  { title: 'Mode', key: 'transportMode', resizable: true },
  { title: 'Revision', key: 'currentRevision', resizable: true },
  { title: 'Stages', key: 'stageCount', resizable: true },
  { title: 'Updated By', key: 'updatedBy', resizable: true },
  { title: 'Updated At', key: 'updatedAt', resizable: true, render: (row: TopologySummary) => new Date(row.updatedAt).toLocaleString() },
]

const toolBars: ToolBar<TopologySummary>[] = [
  { text: 'Delete', func: (rows: TopologySummary[]) => onDelete(rows) },
]

async function refresh() {
  loading.value = true
  try {
    topologies.value = (await GetTopologies()) ?? []
  } finally {
    loading.value = false
  }
}

async function select(row: TopologySummary) {
  detailLoading.value = true
  try {
    const [detail, yaml, revs] = await Promise.all([
      GetTopology(row.id),
      ExportTopologyYaml(row.id),
      GetTopologyRevisions(row.id),
    ])
    selected.value = detail
    yamlText.value = yaml
    revisions.value = revs
    diffTo.value = detail.currentRevision
    diffFrom.value = Math.max(1, detail.currentRevision - 1)
    diffContainer.value?.replaceChildren()
  } finally {
    detailLoading.value = false
  }
}

const pendingDelete = ref<TopologySummary | null>(null)

function onDelete(rows: TopologySummary[]) {
  if (rows.length === 0) {
    window.$toast.warning('Please select a topology')
    return
  }
  pendingDelete.value = rows[0]
}

async function confirmDelete() {
  const row = pendingDelete.value
  pendingDelete.value = null
  if (!row) return
  await DeleteTopology(row.id)
  if (selected.value?.id === row.id) selected.value = null
  await refresh()
}

// The topology changed under the import dialog: reload it so the dialog
// retries against the latest revision while keeping the user's YAML.
async function onConflict() {
  if (selected.value) await select(selected.value)
}

function openCreate() {
  importForUpdate.value = false
  importOpen.value = true
}

function openUpdate() {
  importForUpdate.value = true
  importOpen.value = true
}

async function onApplied() {
  const id = selected.value?.id
  await refresh()
  const row = topologies.value.find(t => t.id === id)
  if (importForUpdate.value && row) await select(row)
}

async function copyYaml() {
  await navigator.clipboard.writeText(yamlText.value)
  window.$toast.success('YAML copied')
}

function downloadYaml() {
  if (!selected.value) return
  const url = URL.createObjectURL(new Blob([yamlText.value], { type: 'application/yaml' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${selected.value.name}.yaml`
  a.click()
  URL.revokeObjectURL(url)
}

async function compare() {
  if (!selected.value || !diffFrom.value || !diffTo.value) return
  const [a, b] = await Promise.all([
    ExportTopologyYaml(selected.value.id, diffFrom.value),
    ExportTopologyYaml(selected.value.id, diffTo.value),
  ])
  await nextTick()
  const container = diffContainer.value
  if (!container) return
  container.replaceChildren()
  const patch = createTwoFilesPatch(`revision ${diffFrom.value}`, `revision ${diffTo.value}`, a, b)
  new Diff2HtmlUI(container, patch, {
    outputFormat: 'side-by-side',
    drawFileList: false,
    matching: 'words',
    fileContentToggle: false,
    highlight: false,
  }).draw()
}

onMounted(refresh)
</script>

<template>
  <TopologyImportDialog
    :open="importOpen"
    :topology-id="importForUpdate ? selected?.id : undefined"
    :base-revision="importForUpdate ? selected?.currentRevision : undefined"
    :initial-yaml="importForUpdate ? yamlText : ''"
    @close="importOpen = false"
    @applied="onApplied"
    @conflict="onConflict"
  />

  <ui5-dialog
    header-text="Delete topology"
    :open="pendingDelete !== null"
    @before-close="pendingDelete = null"
    style="width: 32rem;"
  >
    <ui5-text>
      Delete topology <strong>{{ pendingDelete?.name }}</strong>? It disappears from the list and can no longer be
      viewed or exported here; its name becomes free for a new topology.
    </ui5-text>
    <ui5-toolbar slot="footer">
      <ui5-toolbar-button design="Negative" text="Delete" @click="confirmDelete" />
      <ui5-toolbar-button design="Transparent" text="Cancel" @click="pendingDelete = null" />
    </ui5-toolbar>
  </ui5-dialog>

  <data-table
    title="Delivery Topologies"
    :columns="columns"
    :data="topologies"
    :custom-tool-bars="canManage ? toolBars : []"
    :handle-add="canManage ? openCreate : undefined"
    :row-key="(row: TopologySummary) => row.id"
    :row-click="select"
    :key="topologies.length"
    :loading="loading"
  />

  <ui5-busy-indicator v-if="detailLoading" active size="Medium" style="width: 100%; margin-top: 1rem;" />

  <section v-if="selected && !detailLoading" class="detail">
    <div class="detail-header">
      <ui5-title level="H4">{{ selected.name }}</ui5-title>
      <ui5-tag design="Information">{{ selected.transportMode }}</ui5-tag>
      <ui5-tag design="Neutral">revision {{ selected.currentRevision }}</ui5-tag>
      <ui5-text v-if="selected.description" class="muted">{{ selected.description }}</ui5-text>
      <span class="spacer" />
      <ui5-button v-if="canManage" @click="openUpdate">Import YAML as new revision</ui5-button>
    </div>

    <ui5-tabcontainer>
      <ui5-tab text="Plan" selected>
        <TopologyPlanPanel
          :plan="selected.plan"
          :violations="selected.violations"
          :rejections="selected.rejections"
        />
      </ui5-tab>

      <ui5-tab text="YAML">
        <div class="row">
          <ui5-button icon="copy" @click="copyYaml">Copy</ui5-button>
          <ui5-button icon="download" @click="downloadYaml">Download</ui5-button>
        </div>
        <pre class="yaml">{{ yamlText }}</pre>
      </ui5-tab>

      <ui5-tab text="History">
        <div v-for="r in revisions" :key="r.revision" class="rev">
          <ui5-tag :design="r.revision === selected.currentRevision ? 'Positive' : 'Neutral'">rev {{ r.revision }}</ui5-tag>
          <ui5-text>{{ new Date(r.createdAt).toLocaleString() }} · {{ r.createdBy }}</ui5-text>
        </div>
        <div v-if="revisions.length > 1" class="row compare">
          <ui5-select @change="diffFrom = Number($event.detail.selectedOption.value)">
            <ui5-option v-for="r in revisions" :key="`f${r.revision}`" :value="String(r.revision)" :selected="r.revision === diffFrom">rev {{ r.revision }}</ui5-option>
          </ui5-select>
          <ui5-text>→</ui5-text>
          <ui5-select @change="diffTo = Number($event.detail.selectedOption.value)">
            <ui5-option v-for="r in revisions" :key="`t${r.revision}`" :value="String(r.revision)" :selected="r.revision === diffTo">rev {{ r.revision }}</ui5-option>
          </ui5-select>
          <ui5-button @click="compare">Compare</ui5-button>
        </div>
        <div ref="diffContainer" class="diff" />
      </ui5-tab>
    </ui5-tabcontainer>
  </section>
</template>

<style scoped>
.detail { margin-top: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
.detail-header { display: flex; align-items: center; gap: 0.5rem; }
.spacer { flex: 1; }
.muted { color: var(--sapContent_LabelColor); }
.row { display: flex; gap: 0.5rem; align-items: center; margin: 0.5rem 0; }
.yaml { font-family: var(--sapFontMonospaceFamily, monospace); font-size: 0.85rem; background: var(--sapShell_Background, #f5f6f7); padding: 0.75rem; overflow: auto; }
.rev { display: flex; gap: 0.5rem; align-items: center; margin: 0.25rem 0; }
.compare { margin-top: 1rem; }
.diff { margin-top: 0.5rem; }
</style>
