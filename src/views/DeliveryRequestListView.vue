<template>
  <ui5-dialog :open="showModal" @close="closeCreateDialog" header-text="Create Delivery Request" style="width: 44rem; max-width: 90vw;">
    <div class="dialog-content" style="display: flex; flex-direction: column; gap: 1rem;">
      <div>
        <ui5-label style="font-weight: bold;" required>Name:</ui5-label>
        <ui5-input v-model="selectedDeliveryRequest.Name" placeholder="Delivery Request Name" style="width: 100%;" />
      </div>
      <div>
        <ui5-label style="font-weight: bold;" :required="selectedDeliveryRequest.DeliveryRule?.RequireJira">JIRA Link:</ui5-label>
        <ui5-input v-model="selectedDeliveryRequest.JiraLink" placeholder="Jira Link" style="width: 100%;" />
      </div>
      <div>
        <ui5-label style="font-weight: bold;" required>Delivery Rule:</ui5-label>
        <ui5-combobox
          :value="String(selectedDeliveryRequest.DeliveryRule?.Name || '')"
          @change="handleRuleChange"
          placeholder="Choose Delivery Rule"
          filter="Contains"
          style="width: 100%;">
          <ui5-cb-item
            v-for="option in deliveryRuleOptions"
            :key="option.value.ID"
            :id="`delivery-rule-option-${option.value.ID}`"
            :additional-text="`#${option.value.ID}`"
            :text="option.label"
            :disabled="option.disabled"
          />
        </ui5-combobox>
      </div>
      <div v-if="selectedDeliveryRequest.DeliveryRule">
        <ui5-label style="font-weight: bold;">Topology:</ui5-label>
        <div style="margin-top: 4px;">
          <ui5-tag v-if="selectedDeliveryRequest.DeliveryRule.TopologyID" design="Information">
            {{ selectedDeliveryRequest.DeliveryRule.Topology?.Name || `#${selectedDeliveryRequest.DeliveryRule.TopologyID}` }}
          </ui5-tag>
          <ui5-message-strip v-else design="Negative" hide-close-button>
            This delivery rule is not bound to a topology. Bind a topology in Delivery Rules before creating a DR.
          </ui5-message-strip>
        </div>
      </div>
      <div v-if="selectedDeliveryRequest.DeliveryRule?.TopologyID" style="border: 1px solid var(--sapList_BorderColor, #ddd); border-radius: 4px; padding: 0.5rem 0.75rem; max-height: 16rem; overflow: auto;">
        <ui5-busy-indicator v-if="ruleTopologyLoading" active size="Small" />
        <ui5-message-strip v-else-if="ruleTopologyError" design="Negative" hide-close-button>
          {{ ruleTopologyError }}
        </ui5-message-strip>
        <ResolvedTopologyPanel
          v-else-if="ruleTopologyDetail"
          :resolved-topology="ruleTopologyDetail.resolvedTopology"
          :violations="ruleTopologyDetail.violations"
          :rejections="ruleTopologyDetail.rejections"
        />
      </div>
      <div>
        <ui5-label style="font-weight: bold;">Allowed Version Pattern:</ui5-label>
        <ui5-text v-if="selectedDeliveryRequest.DeliveryRule" style="display: block;">
          {{ selectedDeliveryRequest.DeliveryRule.VersionPattern }}
        </ui5-text>
      </div>
      <div v-if="createErrors.length" style="display: flex; flex-direction: column; gap: 0.35rem;">
        <ui5-message-strip v-for="(msg, idx) in createErrors" :key="idx" design="Negative" hide-close-button>
          {{ msg }}
        </ui5-message-strip>
      </div>
    </div>
    <!-- Native UI5 Web Component slot, not Vue's deprecated slot syntax. -->
    <!-- eslint-disable-next-line vue/no-deprecated-slot-attribute -->
    <ui5-toolbar slot="footer">
      <ui5-toolbar-button v-if="hasScope('DeliveryRequest.Write')" class="dialogCloser" design="Emphasized" text="Create" @click="onCreate"></ui5-toolbar-button>
      <ui5-toolbar-button class="dialogCloser" design="Transparent" text="Cancel" @click="closeCreateDialog"></ui5-toolbar-button>
    </ui5-toolbar>
  </ui5-dialog>
  <div style="display: flex; align-items: center; gap: 8px; padding: 8px 0;">
    <ui5-segmented-button>
      <ui5-segmented-button-item
        v-for="key in filterKeys" :key="key"
        :pressed="activeFilter === key"
        @click="activeFilter = key">
        {{ key }} ({{ filterCounts[key] }})
      </ui5-segmented-button-item>
    </ui5-segmented-button>
    <ui5-input
      :value="searchKeyword"
      @input="handleSearchInput"
      placeholder="Search by ID, name, status, Jira, tenant, rule, user..."
      style="width: 28rem;"
    />
  </div>
  <ConfirmDeleteDialog
    :open="showDeleteDialog"
    :name="pendingDeleteRows[0]?.Name ?? ''"
    @confirm="confirmDelete"
    @close="showDeleteDialog = false"
  />
  <data-table
    title="Delivery Requests"
    :columns="deliveryRequestColumns"
    :data="filteredDeliveryRequests"
    :custom-tool-bars="toolBars"
    :handle-add="openCreateDialog"
    :row-key="(row: DeliveryRequest) => row.ID"
    :row-click="handleRowClick"
    :loading="loading"
    :growing="true"
    :total="total"
    @load-more="loadMoreDeliveryRequests"
  />
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import DataTable from '@/components/DataTable.vue'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import ResolvedTopologyPanel from '@/components/ResolvedTopologyPanel.vue'
import { deliveryRequestColumns, type ToolBar } from '@/service/consts'
import { DeleteDeliveryRequest, GetDeliveryRequests, CreateDeliveryRequest, GetDeliveryRules, GetTopology, CurrentUser, GetDrCounts } from '@/service/api';
import type { DeliveryRequest, DeliveryRule, TopologyDetail } from '@/service/model';
import { isRecord, requestError } from '@/service/topologyGuards'
import { STATUS_FILTER_GROUPS, type StatusFilterKey } from '@/service/statuses';
import { sortByOwnerAndDate } from '@/service/sort';
import { useAuth } from '@/composables/useAuth'
import { useUserCache } from '@/composables/useUserCache'

import "@ui5/webcomponents/dist/Dialog.js";
import "@ui5/webcomponents/dist/Button.js";
import "@ui5/webcomponents/dist/BusyIndicator.js";
import "@ui5/webcomponents/dist/Input.js";
import "@ui5/webcomponents/dist/Label.js";
import "@ui5/webcomponents/dist/MessageStrip.js";
import "@ui5/webcomponents/dist/ComboBox.js";
import "@ui5/webcomponents/dist/ComboBoxItem.js";
import "@ui5/webcomponents/dist/Tag.js";
import "@ui5/webcomponents/dist/Text.js";
import "@ui5/webcomponents/dist/Toolbar.js"
import "@ui5/webcomponents/dist/ToolbarButton.js"
import "@ui5/webcomponents/dist/SegmentedButton.js"
import "@ui5/webcomponents/dist/SegmentedButtonItem.js"
export default defineComponent({
  components: { DataTable, ConfirmDeleteDialog, ResolvedTopologyPanel },
  setup() {
    const { hasScope } = useAuth()
    const { fetchUserInfo } = useUserCache()
    return { hasScope, fetchUserInfo }
  },
  data(){
    const toolBars: ToolBar[] = [
      {
        text: 'Delete',
        func: (row:DeliveryRequest[]) => (this.handleDelete(row))
      }
    ]
    return {
      deliveryRequestColumns,
      deliveryRequests: [] as DeliveryRequest[],
      toolBars,
      showModal: false,
      selectedDeliveryRequest: {} as DeliveryRequest,
      deliveryRuleOptions: [] as {label: string, value: DeliveryRule, disabled: boolean}[],
      loading: false as boolean,
      showDeleteDialog: false,
      pendingDeleteRows: [] as DeliveryRequest[],
      activeFilter: 'In Progress' as StatusFilterKey,
      searchKeyword: '',
      currentPage: 1,
      pageSize: 20,
      total: 0,
      statusCounts: {} as Record<string, number>,
      totalCount: 0,
      currentUserEmail: '',
      ruleTopologyDetail: null as TopologyDetail | null,
      ruleTopologyLoading: false,
      ruleTopologyError: '',
      ruleTopologySeq: 0,
      createErrors: [] as string[],
    }
  },
  computed: {
    filterKeys(): StatusFilterKey[] {
      return Object.keys(STATUS_FILTER_GROUPS) as StatusFilterKey[]
    },
    filterCounts(): Record<StatusFilterKey, number> {
      // Counts come from the backend /counts endpoint (per aggregate_status),
      // so badges reflect true totals independent of pagination.
      const counts = {} as Record<StatusFilterKey, number>
      for (const key of this.filterKeys) {
        const group = STATUS_FILTER_GROUPS[key]
        if (group === null) {
          counts[key] = this.totalCount
        } else {
          let sum = 0
          for (const s of group) sum += this.statusCounts[s] || 0
          counts[key] = sum
        }
      }
      return counts
    },
    searchedDeliveryRequests(): DeliveryRequest[] {
      const kw = this.searchKeyword.trim().toLowerCase()
      if (!kw) return this.deliveryRequests
      return this.deliveryRequests.filter(dr => this.matchesKeyword(dr, kw))
    },
    filteredDeliveryRequests(): DeliveryRequest[] {
      // Status filtering is done server-side (see loadDeliveryRequests); here we
      // only apply the client-side keyword search over the loaded page(s) + sort.
      return sortByOwnerAndDate(this.searchedDeliveryRequests, this.currentUserEmail)
    },
  },
  methods: {
    handleSearchInput(event: any) {
      this.searchKeyword = event?.target?.value || ''
    },
    matchesKeyword(dr: DeliveryRequest, kw: string): boolean {
      return [
        String(dr.ID || ''),
        dr.Name || '',
        dr.AggregateStatus || '',
        dr.JiraLink || '',
        dr.SourceTenant?.Name || '',
        dr.DeliveryRule?.Name || '',
        dr.CreatedBy || '',
        dr.UpdatedBy || '',
      ].some(v => v.toLowerCase().includes(kw))
    },
    openCreateDialog() {
      this.selectedDeliveryRequest = {} as DeliveryRequest
      this.ruleTopologyDetail = null
      this.ruleTopologyError = ''
      this.ruleTopologyLoading = false
      this.createErrors = []
      this.showModal = true
    },
    closeCreateDialog() {
      this.ruleTopologySeq++
      this.showModal = false
      this.createErrors = []
      this.ruleTopologyDetail = null
      this.ruleTopologyError = ''
      this.ruleTopologyLoading = false
    },
    async loadRuleTopology(topologyId: number | null | undefined) {
      const seq = ++this.ruleTopologySeq
      this.ruleTopologyDetail = null
      this.ruleTopologyError = ''
      if (!topologyId) {
        this.ruleTopologyLoading = false
        return
      }
      this.ruleTopologyLoading = true
      try {
        const detail = await GetTopology(topologyId)
        if (this.ruleTopologySeq !== seq || !this.showModal) return
        this.ruleTopologyDetail = detail
      } catch (e) {
        if (this.ruleTopologySeq !== seq || !this.showModal) return
        this.ruleTopologyError = `Unable to load resolved topology: ${requestError(e).message}`
      } finally {
        if (this.ruleTopologySeq === seq) {
          this.ruleTopologyLoading = false
        }
      }
    },
    handleRuleChange(event: any) {
      const selectedId = event.target.value
      const selectedOption = this.deliveryRuleOptions.find(op => op.label === selectedId)
      if (selectedOption) {
        this.selectedDeliveryRequest.DeliveryRule = selectedOption.value
        this.createErrors = []
        void this.loadRuleTopology(selectedOption.value.TopologyID)
      }
    },
    handleRowClick(row: DeliveryRequest) {
      this.$router.push({ path: `/delivery-request/${row.ID}` })
    },
    // The aggregate_status values to request for the active tab.
    // `undefined` (for the "All" group) means no status filter.
    currentStatuses(): string[] | undefined {
      const group = STATUS_FILTER_GROUPS[this.activeFilter]
      return group === null ? undefined : Array.from(group as Set<string>)
    },
    async loadCounts() {
      const res = await GetDrCounts()
      this.statusCounts = res?.StatusCounts || {}
      this.totalCount = res?.Total || 0
    },
    async loadDeliveryRequests() {
      this.loading = true
      this.currentPage = 1
      const resp = await GetDeliveryRequests(this.currentPage, this.pageSize, this.currentStatuses())
      await Promise.all(
        resp.items.map(async (dr) => {
          dr.CreatedBy = (await this.fetchUserInfo(dr.CreatedBy)).email
          dr.UpdatedBy = (await this.fetchUserInfo(dr.UpdatedBy)).email
        })
      )
      this.deliveryRequests = resp.items
      this.total = resp.total
      this.loading = false
    },
    async loadMoreDeliveryRequests() {
      if (this.deliveryRequests.length >= this.total) return
      this.loading = true
      this.currentPage++
      const resp = await GetDeliveryRequests(this.currentPage, this.pageSize, this.currentStatuses())
      await Promise.all(
        resp.items.map(async (dr) => {
          dr.CreatedBy = (await this.fetchUserInfo(dr.CreatedBy)).email
          dr.UpdatedBy = (await this.fetchUserInfo(dr.UpdatedBy)).email
        })
      )
      this.deliveryRequests.push(...resp.items)
      this.total = resp.total
      this.loading = false
    },
    async onCreate() {
      this.createErrors = []
      try {
        await CreateDeliveryRequest({
          Name: this.selectedDeliveryRequest.Name,
          Description: this.selectedDeliveryRequest.Description,
          JiraLink: this.selectedDeliveryRequest.JiraLink,
          DeliveryRuleID: this.selectedDeliveryRequest.DeliveryRule?.ID || 0,
        })
        this.closeCreateDialog()
        await Promise.all([this.loadDeliveryRequests(), this.loadCounts()])
        window.$toast?.success?.('Saved')
      } catch (e) {
        const err = requestError(e)
        if (Array.isArray(err.details) && err.details.length > 0) {
          this.createErrors = err.details.map(item => {
            if (isRecord(item) && typeof item.message === 'string') {
              const stage = typeof item.stage === 'string' && item.stage ? ` [${item.stage}]` : ''
              const code = typeof item.code === 'string' && item.code ? `${item.code}` : ''
              return `${code}${stage}${code || stage ? ': ' : ''}${item.message}`
            }
            return String(item)
          })
        } else {
          this.createErrors = [err.message]
        }
      }
    },
    handleDelete(rows: DeliveryRequest[]) {
      if (rows.length === 0) {
        window.$toast.warning('Please select at least one delivery request')
        return
      }
      this.pendingDeleteRows = rows
      this.showDeleteDialog = true
    },
    async confirmDelete() {
      try {
        await DeleteDeliveryRequest(this.pendingDeleteRows[0].ID)
        this.showDeleteDialog = false
        this.pendingDeleteRows = []
        await Promise.all([this.loadDeliveryRequests(), this.loadCounts()])
        window.$toast?.success?.('Deleted')
      } catch (e) {
        // Error displayed by http interceptor
      }
    },
  },
  watch: {
    // Switching tabs re-queries the backend from page 1 with the tab's status set,
    // so each status shows its full paginated result rather than a client-side
    // slice of the "All" page.
    activeFilter() {
      this.loadDeliveryRequests()
    },
  },
  async created() {
    const user = await CurrentUser()
    this.currentUserEmail = user?.email || ''
    await Promise.all([this.loadDeliveryRequests(), this.loadCounts()])
    const options = await GetDeliveryRules()
    this.deliveryRuleOptions = options.map(op => ({ label: op.Name, value: op, disabled: !op.Active }))
  },
  mounted() {
    // No real-time WS subscription — ListView uses pure HTTP (route enter / user action triggers reload)
  },
  beforeUnmount() {
    // nothing to clean up
  },
})
</script>
<style scoped>
</style>