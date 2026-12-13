<template>
    <ui5-dialog
        :header-text="selDeliveryRule.ID ? 'Edit Delivery Rule' : 'Create Delivery Rule'"
        :open="showModal"
        @before-close="onBeforeClose"
        @close="closeModal"
        style="width: 46rem; max-width: 90vw;"
    >
        <div class="flex-vertical">
            <ui5-text style="font-weight: bold;">Name:</ui5-text>
            <ui5-input
                :value="selDeliveryRule.Name || ''"
                @input="selDeliveryRule.Name = $event.target.value"
                @change="selDeliveryRule.Name = $event.target.value"
                placeholder="Rule Name"
                style="width: 100%;"
            />

            <ui5-text style="font-weight: bold;">Version Pattern (glob):</ui5-text>
            <ui5-input
                :value="selDeliveryRule.VersionPattern || ''"
                @input="selDeliveryRule.VersionPattern = $event.target.value"
                @change="selDeliveryRule.VersionPattern = $event.target.value"
                placeholder="e.g. 5.2.*, 5.*.*, *.*.*"
                style="width: 100%;"
            />

            <ui5-text style="font-weight: bold;">Delivery Topology:</ui5-text>
            <div class="topology-row">
                <ui5-select
                    style="flex: 1;"
                    @change="onTopologySelect"
                >
                    <ui5-option value="" :selected="!selDeliveryRule.TopologyID">
                        -- Select a topology --
                    </ui5-option>
                    <ui5-option
                        v-for="topo in topologies"
                        :key="topo.id"
                        :value="String(topo.id)"
                        :selected="selDeliveryRule.TopologyID === topo.id"
                    >
                        {{ topo.name }} ({{ topo.document.transportMode }} · rev {{ topo.currentRevision }})
                    </ui5-option>
                </ui5-select>
                <ui5-button
                    v-if="selDeliveryRule.TopologyID"
                    design="Transparent"
                    @click="openTopology(selDeliveryRule.TopologyID)"
                >
                    Open Topology
                </ui5-button>
                <ui5-button
                    v-if="hasScope('DeliveryRule.Manage')"
                    design="Transparent"
                    @click="openNewTopology"
                >
                    New Topology
                </ui5-button>
            </div>

            <ui5-message-strip v-if="formError" design="Negative" hide-close-button>
                {{ formError }}
            </ui5-message-strip>

            <div v-if="selDeliveryRule.TopologyID" class="topology-preview">
                <ui5-busy-indicator v-if="topologyPreviewLoading" active size="Small" />
                <ui5-message-strip v-else-if="topologyPreviewError" design="Negative" hide-close-button>
                    {{ topologyPreviewError }}
                </ui5-message-strip>
                <ResolvedTopologyPanel
                    v-else-if="selectedTopologyDetail"
                    :resolved-topology="selectedTopologyDetail.resolvedTopology"
                    :violations="selectedTopologyDetail.violations"
                    :rejections="selectedTopologyDetail.rejections"
                />
            </div>

            <div class="switch-row">
                <div class="switch-item">
                    <ui5-text style="margin-right: 0.5rem; font-weight: bold;">Active:</ui5-text>
                    <ui5-switch
                        :checked="selDeliveryRule.Active"
                        @change="selDeliveryRule.Active = $event.target.checked"
                    />
                </div>
                <div class="switch-item">
                    <ui5-text style="margin-right: 0.5rem; font-weight: bold;">Skip Approve:</ui5-text>
                    <ui5-switch
                        :checked="selDeliveryRule.SkipApprove"
                        @change="selDeliveryRule.SkipApprove = $event.target.checked"
                    />
                </div>
                <div class="switch-item">
                    <ui5-text style="margin-right: 0.5rem; font-weight: bold;">Require Jira:</ui5-text>
                    <ui5-switch
                        :checked="selDeliveryRule.RequireJira"
                        @change="selDeliveryRule.RequireJira = $event.target.checked"
                    />
                </div>
            </div>
        </div>
        <!-- Native UI5 Web Component slot, not Vue's deprecated slot syntax. -->
        <!-- eslint-disable-next-line vue/no-deprecated-slot-attribute -->
        <ui5-toolbar slot="footer">
            <ui5-toolbar-button design="Emphasized" :text="saving ? 'Saving…' : 'Save'" :disabled="saving" @click="onSave"></ui5-toolbar-button>
            <ui5-toolbar-button design="Transparent" text="Cancel" :disabled="saving" @click="closeModal"></ui5-toolbar-button>
        </ui5-toolbar>
    </ui5-dialog>

    <div style="display: flex; align-items: center; gap: 8px; padding: 8px 0;">
        <ui5-segmented-button>
            <ui5-segmented-button-item
                v-for="key in filterKeys"
                :key="key"
                :pressed="activeFilter === key"
                @click="activeFilter = key"
            >
                {{ key }} ({{ filterCounts[key] }})
            </ui5-segmented-button-item>
        </ui5-segmented-button>
    </div>

    <data-table
        title="Delivery Rules"
        :columns="deliveryRuleColumns"
        :data="filteredRules"
        :custom-tool-bars="hasScope('DeliveryRule.Manage') ? toolBars : []"
        :handle-add="hasScope('DeliveryRule.Manage') ? handleAdd : undefined"
        :row-key="(row: DeliveryRule) => row.ID"
        :key="rules.length"
        :loading="loading"
    />
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import DataTable from '@/components/DataTable.vue'
import ResolvedTopologyPanel from '@/components/ResolvedTopologyPanel.vue'
import { type ToolBar, deliveryRuleColumns } from '@/service/consts'
import {
    GetDeliveryRules,
    UpsertDeliveryRule,
    DeleteDeliveryRule,
    GetTopologies,
    GetTopology,
} from '@/service/api'
import type { DeliveryRule, TopologyDetail, TopologySummary } from '@/service/model'
import { isRecord, readStringValue, requestError } from '@/service/topologyGuards'
import '@ui5/webcomponents/dist/Dialog.js'
import '@ui5/webcomponents/dist/Toolbar.js'
import '@ui5/webcomponents/dist/ToolbarButton.js'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/BusyIndicator.js'
import '@ui5/webcomponents/dist/Input.js'
import '@ui5/webcomponents/dist/MessageStrip.js'
import '@ui5/webcomponents/dist/Select.js'
import '@ui5/webcomponents/dist/Option.js'
import '@ui5/webcomponents/dist/Switch.js'
import '@ui5/webcomponents/dist/Tag.js'
import '@ui5/webcomponents/dist/Text.js'
import '@ui5/webcomponents/dist/SegmentedButton.js'
import '@ui5/webcomponents/dist/SegmentedButtonItem.js'
import { useAuth } from '@/composables/useAuth'

type RuleFilterKey = 'All' | 'Active' | 'Unbound' | 'Skip Approve' | 'Require Jira'

export default defineComponent({
    components: { DataTable, ResolvedTopologyPanel },
    setup() {
        const { hasScope } = useAuth()
        return { hasScope }
    },
    data() {
        const toolBars: ToolBar<DeliveryRule>[] = [
            { text: 'Edit', func: (rows: DeliveryRule[]) => this.handleEdit(rows) },
            { text: 'Delete', func: (rows: DeliveryRule[]) => this.handleDelete(rows) },
        ]
        return {
            deliveryRuleColumns,
            rules: [] as DeliveryRule[],
            topologies: [] as TopologySummary[],
            activeFilter: 'All' as RuleFilterKey,
            showModal: false,
            toolBars,
            selDeliveryRule: {} as DeliveryRule,
            selectedTopologyDetail: null as TopologyDetail | null,
            topologyPreviewLoading: false,
            topologyPreviewError: '',
            previewSequence: 0,
            formError: '',
            loading: false,
            saving: false,
        }
    },
    methods: {
        async refresh() {
            this.loading = true
            try {
                this.rules = await GetDeliveryRules() || []
                this.rules.sort((a, b) => (a.Name || '').localeCompare(b.Name || ''))
                this.closeModal()
            } finally {
                this.loading = false
            }
        },
        async refreshTopologies() {
            this.topologies = await GetTopologies() || []
        },
        closeModal() {
            this.previewSequence++
            this.showModal = false
            this.formError = ''
            this.topologyPreviewLoading = false
            this.topologyPreviewError = ''
            this.selectedTopologyDetail = null
        },
        async loadTopologyPreview(topologyId: number | null | undefined) {
            const seq = ++this.previewSequence
            this.selectedTopologyDetail = null
            this.topologyPreviewError = ''
            if (!topologyId) {
                this.topologyPreviewLoading = false
                return
            }
            this.topologyPreviewLoading = true
            try {
                const detail = await GetTopology(topologyId)
                if (this.previewSequence !== seq || !this.showModal) return
                this.selectedTopologyDetail = detail
            } catch (e) {
                if (this.previewSequence !== seq || !this.showModal) return
                this.topologyPreviewError = `Unable to load resolved topology: ${requestError(e).message}`
            } finally {
                if (this.previewSequence === seq) {
                    this.topologyPreviewLoading = false
                }
            }
        },
        onTopologySelect(event: Event) {
            if (!('detail' in event) || !isRecord(event.detail)) return
            const raw = readStringValue(event.detail.selectedOption)
            const id = raw ? Number(raw) : 0
            this.formError = ''
            this.selDeliveryRule.TopologyID = Number.isInteger(id) && id > 0 ? id : null
            void this.loadTopologyPreview(this.selDeliveryRule.TopologyID)
        },
        openTopology(id: number) {
            this.closeModal()
            void this.$router?.push({ path: '/config/delivery-topology', query: { topologyId: String(id) } })
        },
        openNewTopology() {
            this.closeModal()
            void this.$router?.push({ path: '/config/delivery-topology', query: { create: '1' } })
        },
        async onSave() {
            // Re-entrancy guard: block duplicate submits from double-clicks or
            // repeated clicks during a slow save (prevents duplicate rule creation).
            if (this.saving) return
            if (!this.selDeliveryRule.TopologyID) {
                this.formError = 'Please select a delivery topology.'
                return
            }
            this.formError = ''
            this.saving = true
            try {
                await UpsertDeliveryRule({
                    ID: this.selDeliveryRule.ID,
                    Name: this.selDeliveryRule.Name,
                    VersionPattern: this.selDeliveryRule.VersionPattern,
                    TopologyID: this.selDeliveryRule.TopologyID,
                    Active: Boolean(this.selDeliveryRule.Active),
                    SkipApprove: Boolean(this.selDeliveryRule.SkipApprove),
                    RequireJira: Boolean(this.selDeliveryRule.RequireJira),
                } as DeliveryRule)
                // refresh() closes the modal on success. On error the promise
                // rejects (toast shown by the http interceptor) and the modal
                // stays open so the user can correct the input.
                await this.refresh()
            } finally {
                this.saving = false
            }
        },
        // Prevent the dialog from closing (ESC / backdrop) while a save is in flight.
        onBeforeClose(e: CustomEvent) {
            if (this.saving) e.preventDefault()
        },
        async handleDelete(rows: DeliveryRule[]) {
            if (rows.length === 0) {
                window.$toast.warning('Please select a delivery rule')
                return
            }
            await DeleteDeliveryRule(rows[0].ID)
            await this.refresh()
        },
        handleAdd() {
            this.formError = ''
            this.selDeliveryRule = {
                Active: true,
                SkipApprove: false,
                RequireJira: false,
                TopologyID: null,
            } as DeliveryRule
            this.selectedTopologyDetail = null
            this.topologyPreviewError = ''
            this.showModal = true
            void this.refreshTopologies()
        },
        handleEdit(rows: DeliveryRule[]) {
            if (rows.length === 0) {
                window.$toast.warning('Please select a delivery rule')
                return
            }
            this.formError = ''
            this.selDeliveryRule = { ...rows[0] }
            this.showModal = true
            void this.refreshTopologies()
            void this.loadTopologyPreview(this.selDeliveryRule.TopologyID)
        },
    },
    computed: {
        filterKeys(): RuleFilterKey[] {
            return ['All', 'Active', 'Unbound', 'Skip Approve', 'Require Jira']
        },
        filterCounts(): Record<RuleFilterKey, number> {
            return {
                All: this.rules.length,
                Active: this.rules.filter(r => r.Active).length,
                Unbound: this.rules.filter(r => !r.TopologyID).length,
                'Skip Approve': this.rules.filter(r => r.SkipApprove).length,
                'Require Jira': this.rules.filter(r => r.RequireJira).length,
            }
        },
        filteredRules(): DeliveryRule[] {
            switch (this.activeFilter) {
                case 'Active':
                    return this.rules.filter(r => r.Active)
                case 'Unbound':
                    return this.rules.filter(r => !r.TopologyID)
                case 'Skip Approve':
                    return this.rules.filter(r => r.SkipApprove)
                case 'Require Jira':
                    return this.rules.filter(r => r.RequireJira)
                case 'All':
                default:
                    return this.rules
            }
        },
    },
    async created() {
        await Promise.all([this.refresh(), this.refreshTopologies()])
    },
})
</script>

<style scoped>
.flex-vertical {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.topology-row {
    display: flex;
    gap: 8px;
    align-items: center;
}

.topology-preview {
    border: 1px solid var(--sapList_BorderColor, #ddd);
    border-radius: 4px;
    padding: 0.5rem 0.75rem;
    max-height: 18rem;
    overflow: auto;
}

.switch-row {
    display: flex;
    gap: 2rem;
    margin-top: 4px;
}

.switch-item {
    display: flex;
    align-items: center;
}
</style>
