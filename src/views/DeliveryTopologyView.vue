<script setup lang="ts">
import { computed, h, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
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
import '@ui5/webcomponents/dist/MessageStrip.js'
import '@ui5/webcomponents/dist/Toolbar.js'
import '@ui5/webcomponents/dist/ToolbarButton.js'
import '@ui5/webcomponents-icons/dist/copy.js'
import '@ui5/webcomponents-icons/dist/download.js'
import DataTable from '@/components/DataTable.vue'
import ResolvedTopologyPanel from '@/components/ResolvedTopologyPanel.vue'
import TopologyGraph from '@/components/TopologyGraph.vue'
import TopologyTmsView from '@/components/TopologyTmsView.vue'
import TopologyImportDialog from '@/components/TopologyImportDialog.vue'
import TopologyFormEditor from '@/components/TopologyFormEditor.vue'
import { DeleteTopology, ExportTopologyYaml, GetCpiTenants, GetLabelUsage, GetTopologies, GetTopology, GetTopologyRevisions, GetTopologyTmsView } from '@/service/api'
import type { Column, ToolBar } from '@/service/consts'
import type { CpiTenant, LabelUsage, TmsView, TopologyDetail, TopologyDocument, TopologyPreview, TopologyRevisionInfo, TopologySummary } from '@/service/model'
import { useAuth } from '@/composables/useAuth'
import { isRecord, readStringValue, requestError } from '@/service/topologyGuards'
import StatusAnnouncement from '@/components/StatusAnnouncement.vue'
import { useStatusAnnouncement } from '@/composables/useStatusAnnouncement'

const { hasScope } = useAuth()
const canManage = computed(() => hasScope('DeliveryRule.Manage'))

const topologies = ref<TopologySummary[]>([])
const loading = ref(false)
const selected = ref<TopologyDetail | null>(null)
const detailLoading = ref(false)
const tmsView = ref<TmsView | null>(null)
const tmsViewLoading = ref(false)
const tmsViewError = ref('')
const yamlText = ref('')
const revisions = ref<TopologyRevisionInfo[]>([])
const diffFrom = ref(0)
const diffTo = ref(0)
const diffContainer = ref<HTMLElement | null>(null)
const error = ref('')
const { announcement, announce, clearAnnouncement } = useStatusAnnouncement()
let alive = true
let selectedId: number | undefined
let selectionSequence = 0
let refreshSequence = 0
let compareSequence = 0
let conflictSequence = 0

function isSelected(id: number, request: number) {
  return alive && selectedId === id && selectionSequence === request
}

function clearSelection() {
  selectionSequence++
  compareSequence++
  selectedId = undefined
  selected.value = null
  tmsView.value = null
  tmsViewLoading.value = false
  tmsViewError.value = ''
  yamlText.value = ''
  revisions.value = []
  diffContainer.value?.replaceChildren()
  detailLoading.value = false
}

const importOpen = ref(false)
const importForUpdate = ref(false)
const importTarget = ref<{ id: number; revision: number; yaml: string } | null>(null)
const conflictReloading = ref(false)
const conflictError = ref('')

const formOpen = ref(false)
const formForUpdate = ref(false)
const formTarget = ref<{ id: number; revision: number; document: TopologyDocument } | null>(null)
const formConflictReloading = ref(false)
const formConflictError = ref('')
const editorTenants = ref<CpiTenant[]>([])
const editorLabelUsage = ref<LabelUsage[]>([])
let formConflictSequence = 0

const columns: Column[] = [
  { type: 'selection', multiple: false },
  { title: 'Name', key: 'name', resizable: true },
  { title: 'Mode', key: 'transportMode', resizable: true, render: (row: TopologySummary) => row.document.transportMode },
  { title: 'Revision', key: 'currentRevision', resizable: true },
  { title: 'Stages', key: 'stages', resizable: true, render: (row: TopologySummary) => String(row.document.stages.length) },
  {
    title: 'Referenced By',
    key: 'referencedByRules',
    resizable: true,
    render: (row: TopologySummary) => {
      const rules = row.referencedByRules ?? []
      if (rules.length === 0) return '—'
      return h(
        'div',
        { style: { display: 'flex', flexWrap: 'wrap', gap: '4px' } },
        rules.map(name => h('ui5-tag', { design: 'Set2', colorScheme: '5' }, { default: () => name })),
      )
    },
  },
  { title: 'Updated By', key: 'updatedBy', resizable: true },
  { title: 'Updated At', key: 'updatedAt', resizable: true, render: (row: TopologySummary) => new Date(row.updatedAt).toLocaleString() },
]

const toolBars: ToolBar<TopologySummary>[] = [
  { text: 'New (Form)', func: () => openFormCreate() },
  { text: 'Delete', func: (rows: TopologySummary[]) => onDelete(rows) },
]

async function refresh(announceFailure = true) {
  const request = ++refreshSequence
  error.value = ''
  loading.value = true
  try {
    const rows = await GetTopologies()
    if (!alive || refreshSequence !== request) return false
    topologies.value = rows ?? []
    return true
  } catch (e) {
    if (alive && refreshSequence === request) {
      error.value = requestError(e).message
      if (announceFailure) announce(`Unable to refresh the topology list: ${error.value}`)
    }
    return false
  } finally {
    if (alive && refreshSequence === request) loading.value = false
  }
}

async function select(row: TopologySummary, keepAnnouncement = false, preloaded?: TopologyDetail) {
  if (!keepAnnouncement) clearAnnouncement()
  const id = row.id
  const request = ++selectionSequence
  selectedId = id
  compareSequence++
  selected.value = null
  tmsView.value = null
  tmsViewLoading.value = false
  tmsViewError.value = ''
  yamlText.value = ''
  revisions.value = []
  diffContainer.value?.replaceChildren()
  error.value = ''
  detailLoading.value = true
  try {
    const [detail, revs] = await Promise.all([
      preloaded ? Promise.resolve(preloaded) : GetTopology(id),
      GetTopologyRevisions(id),
    ])
    if (!isSelected(id, request)) return
    // Bind the YAML to the revision that produced the displayed plan, not to
    // a second independent read of the topology's current revision.
    const yaml = await ExportTopologyYaml(id, detail.currentRevision)
    if (!isSelected(id, request)) return
    selected.value = detail
    yamlText.value = yaml
    revisions.value = revs
    diffTo.value = detail.currentRevision
    diffFrom.value = Math.max(1, detail.currentRevision - 1)
    diffContainer.value?.replaceChildren()
    if (detail.document.transportMode === 'TMS') {
      void loadTmsView(id, request)
    }
    return detail
  } catch (e) {
    if (isSelected(id, request)) {
      error.value = requestError(e).message
      announce(`Unable to load topology details: ${error.value}`)
    }
  } finally {
    if (isSelected(id, request)) detailLoading.value = false
  }
}

async function loadTmsView(id: number, request: number) {
  tmsViewLoading.value = true
  tmsViewError.value = ''
  try {
    const view = await GetTopologyTmsView(id)
    if (!isSelected(id, request)) return
    tmsView.value = view
  } catch (e) {
    if (isSelected(id, request)) {
      tmsViewError.value = `Unable to load Central TMS view: ${requestError(e).message}`
    }
  } finally {
    if (isSelected(id, request)) tmsViewLoading.value = false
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
  clearAnnouncement()
  error.value = ''
  try {
    await DeleteTopology(row.id)
    if (!alive) return
    if (selectedId === row.id) clearSelection()
    await refresh()
  } catch (e) {
    if (alive) {
      error.value = requestError(e).message
      announce(`Topology was not deleted: ${error.value}`)
    }
  }
}

// The topology changed under the import dialog: fetch the latest detail
// directly so reload failures (including 404 after a concurrent delete) surface
// inside the dialog instead of being swallowed by select().
async function onConflict() {
  const target = importTarget.value
  if (!target) return
  const epoch = ++conflictSequence
  conflictReloading.value = true
  conflictError.value = ''
  clearAnnouncement()
  try {
    const detail = await GetTopology(target.id)
    if (!alive || conflictSequence !== epoch || importTarget.value !== target) return
    importTarget.value = { ...target, revision: detail.currentRevision }
    if (selectedId === target.id) {
      void select(detail, true, detail)
    }
  } catch (e) {
    if (!alive || conflictSequence !== epoch || importTarget.value !== target) return
    const err = requestError(e)
    if (err.status === 404 || err.code === 'TOPOLOGY_NOT_FOUND') {
      if (selectedId === target.id) clearSelection()
      void refresh(false)
      conflictError.value = 'This topology no longer exists (it may have been deleted). Your YAML is kept — copy it or create a new topology instead.'
    } else {
      conflictError.value = `The topology changed, but loading the latest revision failed: ${err.message}. Your YAML is kept.`
    }
  } finally {
    if (alive && conflictSequence === epoch) conflictReloading.value = false
  }
}

function closeImport() {
  conflictSequence++
  importOpen.value = false
  importTarget.value = null
  conflictReloading.value = false
  conflictError.value = ''
}

function openCreate() {
  clearAnnouncement()
  conflictSequence++
  conflictReloading.value = false
  conflictError.value = ''
  importForUpdate.value = false
  importTarget.value = null
  importOpen.value = true
}

function openUpdate() {
  if (!selected.value) return
  clearAnnouncement()
  conflictSequence++
  conflictReloading.value = false
  conflictError.value = ''
  importForUpdate.value = true
  importTarget.value = { id: selected.value.id, revision: selected.value.currentRevision, yaml: yamlText.value }
  importOpen.value = true
}

async function loadEditorCatalog() {
  try {
    const [tenants, usage] = await Promise.all([GetCpiTenants(), GetLabelUsage()])
    if (!alive) return
    editorTenants.value = tenants ?? []
    editorLabelUsage.value = usage ?? []
  } catch {
    // Non-fatal: user can still type names/keys even if catalog fetch fails
  }
}

function closeForm() {
  formConflictSequence++
  formOpen.value = false
  formTarget.value = null
  formConflictReloading.value = false
  formConflictError.value = ''
}

function openFormCreate() {
  clearAnnouncement()
  formConflictSequence++
  formConflictReloading.value = false
  formConflictError.value = ''
  formForUpdate.value = false
  formTarget.value = null
  formOpen.value = true
  void loadEditorCatalog()
}

function openFormUpdate() {
  if (!selected.value) return
  clearAnnouncement()
  formConflictSequence++
  formConflictReloading.value = false
  formConflictError.value = ''
  formForUpdate.value = true
  formTarget.value = {
    id: selected.value.id,
    revision: selected.value.currentRevision,
    document: selected.value.document,
  }
  formOpen.value = true
  void loadEditorCatalog()
}

async function onFormConflict() {
  const target = formTarget.value
  if (!target) return
  const epoch = ++formConflictSequence
  formConflictReloading.value = true
  formConflictError.value = ''
  clearAnnouncement()
  try {
    const detail = await GetTopology(target.id)
    if (!alive || formConflictSequence !== epoch || formTarget.value !== target) return
    formTarget.value = { ...target, revision: detail.currentRevision, document: detail.document }
    if (selectedId === target.id) {
      void select(detail, true, detail)
    }
  } catch (e) {
    if (!alive || formConflictSequence !== epoch || formTarget.value !== target) return
    const err = requestError(e)
    if (err.status === 404 || err.code === 'TOPOLOGY_NOT_FOUND') {
      if (selectedId === target.id) clearSelection()
      void refresh(false)
      formConflictError.value = 'This topology no longer exists (it may have been deleted).'
    } else {
      formConflictError.value = `The topology changed, but loading the latest revision failed: ${err.message}.`
    }
  } finally {
    if (alive && formConflictSequence === epoch) formConflictReloading.value = false
  }
}

async function onFormApplied(result: TopologyPreview) {
  importForUpdate.value = formForUpdate.value
  await onApplied(result)
}

async function onApplied(result: TopologyPreview) {
  clearAnnouncement()
  const originalSelection = selectedId
  const request = selectionSequence
  const update = importForUpdate.value
  const refreshed = await refresh(false)
  if (!alive || selectionSequence !== request || selectedId !== originalSelection) return
  const saved = update ? result.changed ? 'Topology updated.' : 'Topology unchanged.' : 'Topology created.'
  if (!refreshed) {
    announce(`${saved} The topology list could not be refreshed.`)
    return
  }
  announce(saved)
  const id = update ? originalSelection : result.topologyId
  if (id === undefined || (update && result.topologyId !== id)) return
  const row = topologies.value.find(t => t.id === id)
  if (row) await select(row, true)
}

async function copyYaml() {
  const id = selectedId
  const request = selectionSequence
  const yaml = yamlText.value
  if (id === undefined || !selected.value) return
  clearAnnouncement()
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable.')
    await navigator.clipboard.writeText(yaml)
    if (isSelected(id, request)) {
      window.$toast.success('YAML copied')
      announce('YAML copied.')
    }
  } catch (e) {
    if (isSelected(id, request)) {
      const message = `Unable to copy YAML: ${requestError(e).message}`
      window.$toast.error(message)
      announce(message)
    }
  }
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
  clearAnnouncement()
  const id = selected.value.id
  const selection = selectionSequence
  const request = ++compareSequence
  const from = diffFrom.value
  const to = diffTo.value
  const current = () => isSelected(id, selection) && compareSequence === request && diffFrom.value === from && diffTo.value === to
  error.value = ''
  try {
    const [a, b] = await Promise.all([ExportTopologyYaml(id, from), ExportTopologyYaml(id, to)])
    if (!current()) return
    await nextTick()
    const container = diffContainer.value
    if (!current() || !container) return
    container.replaceChildren()
    const patch = createTwoFilesPatch(`revision ${from}`, `revision ${to}`, a, b)
    new Diff2HtmlUI(container, patch, {
      outputFormat: 'side-by-side',
      drawFileList: false,
      matching: 'words',
      fileContentToggle: false,
      highlight: false,
    }).draw()
  } catch (e) {
    if (current()) {
      error.value = requestError(e).message
      announce(`Unable to compare topology revisions: ${error.value}`)
    }
  }
}

function onRevisionChange(side: 'from' | 'to', event: Event) {
  if (!('detail' in event) || !isRecord(event.detail)) return
  const value = readStringValue(event.detail.selectedOption)
  const revision = Number(value)
  if (value === undefined || !Number.isInteger(revision) || revision < 1) return
  clearAnnouncement()
  if (side === 'from') diffFrom.value = revision
  else diffTo.value = revision
  compareSequence++
  diffContainer.value?.replaceChildren()
}

onMounted(async () => {
  const ok = await refresh()
  if (!alive || !ok) return
  const params = new URLSearchParams(window.location.search)
  const requestedId = Number(params.get('topologyId'))
  if (Number.isInteger(requestedId) && requestedId > 0) {
    const row = topologies.value.find(t => t.id === requestedId)
    if (row) await select(row)
    return
  }
  if (params.get('create') === '1' && canManage.value) {
    openCreate()
  }
})
onBeforeUnmount(() => { alive = false; selectionSequence++; refreshSequence++; compareSequence++; conflictSequence++; formConflictSequence++ })
</script>

<template>
  <StatusAnnouncement :message="announcement" />
  <TopologyImportDialog
    :open="importOpen"
    :topology-id="importForUpdate ? importTarget?.id : undefined"
    :base-revision="importForUpdate ? importTarget?.revision : undefined"
    :initial-yaml="importForUpdate ? importTarget?.yaml : ''"
    :conflict-reloading="conflictReloading"
    :conflict-error="conflictError"
    @close="closeImport"
    @applied="onApplied"
    @conflict="onConflict"
  />
  <TopologyFormEditor
    :open="formOpen"
    :topology-id="formForUpdate ? formTarget?.id : undefined"
    :base-revision="formForUpdate ? formTarget?.revision : undefined"
    :initial-document="formForUpdate ? formTarget?.document : null"
    :tenants="editorTenants"
    :label-usage="editorLabelUsage"
    :conflict-reloading="formConflictReloading"
    :conflict-error="formConflictError"
    @close="closeForm"
    @applied="onFormApplied"
    @conflict="onFormConflict"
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
    <ui5-message-strip
      v-if="pendingDelete?.referencedByRules?.length"
      design="Critical"
      hide-close-button
      style="margin-top: 0.75rem;"
    >
      Referenced by {{ pendingDelete.referencedByRules.join(', ') }}. Rebind or delete those rules first.
    </ui5-message-strip>
    <!-- Native UI5 Web Component slot, not Vue's deprecated slot syntax. -->
    <!-- eslint-disable-next-line vue/no-deprecated-slot-attribute -->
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
  <ui5-message-strip v-if="error" design="Negative" hide-close-button>{{ error }}</ui5-message-strip>

  <section v-if="selected && !detailLoading" class="detail">
    <div class="detail-header">
      <ui5-title level="H4">{{ selected.name }}</ui5-title>
      <ui5-tag design="Information">{{ selected.document.transportMode }}</ui5-tag>
      <ui5-tag design="Neutral">revision {{ selected.currentRevision }}</ui5-tag>
      <ui5-text v-if="selected.document.description" class="muted">{{ selected.document.description }}</ui5-text>
      <span class="spacer" />
      <ui5-button v-if="canManage" design="Emphasized" @click="openFormUpdate">Edit Form</ui5-button>
      <ui5-button v-if="canManage" @click="openUpdate">Import YAML as new revision</ui5-button>
    </div>
    <div v-if="selected.referencedByRules?.length" class="row">
      <ui5-text class="muted">Referenced by rules:</ui5-text>
      <ui5-tag v-for="ruleName in selected.referencedByRules" :key="ruleName" design="Set2" color-scheme="5">
        {{ ruleName }}
      </ui5-tag>
    </div>

    <ui5-tabcontainer>
      <ui5-tab text="Resolved" selected>
        <div
          class="visual-grid"
          :class="{ 'visual-grid-two': selected.document.transportMode === 'TMS' }"
        >
          <div class="visual-pane">
            <strong>Topology Stage Graph</strong>
            <TopologyGraph
              :resolved-topology="selected.resolvedTopology"
              :document="selected.document"
              height="280px"
            />
          </div>
          <div v-if="selected.document.transportMode === 'TMS'" class="visual-pane">
            <TopologyTmsView
              :view="tmsView"
              :loading="tmsViewLoading"
              :error="tmsViewError"
              height="280px"
            />
          </div>
        </div>
        <ResolvedTopologyPanel
          :resolved-topology="selected.resolvedTopology"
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
          <ui5-select @change="onRevisionChange('from', $event)">
            <ui5-option v-for="r in revisions" :key="`f${r.revision}`" :value="String(r.revision)" :selected="r.revision === diffFrom">rev {{ r.revision }}</ui5-option>
          </ui5-select>
          <ui5-text>→</ui5-text>
          <ui5-select @change="onRevisionChange('to', $event)">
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
.visual-grid { display: grid; grid-template-columns: 1fr; gap: 1rem; margin-bottom: 1rem; }
.visual-grid-two { grid-template-columns: 1fr 1fr; }
.visual-pane { display: flex; flex-direction: column; gap: 0.5rem; min-width: 0; }
@media (max-width: 1100px) {
  .visual-grid-two { grid-template-columns: 1fr; }
}
.compare { margin-top: 1rem; }
.diff { margin-top: 0.5rem; }
</style>
