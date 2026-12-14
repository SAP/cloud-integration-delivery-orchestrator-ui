import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import DeliveryRequestView from './DeliveryRequestView.vue'
import { Approve, GetDeliveryRequest, GetDrDrift } from '@/service/api'
import type { DeliveryRequest } from '@/service/model'

vi.mock('@ui5/webcomponents-fiori/dist/DynamicPage.js', () => ({}))
vi.mock('@ui5/webcomponents-fiori/dist/DynamicPageTitle.js', () => ({}))
vi.mock('@ui5/webcomponents-fiori/dist/DynamicPageHeader.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Label.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Tag.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Breadcrumbs.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/BreadcrumbsItem.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Title.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Toolbar.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/ToolbarButton.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Button.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/List.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/ListItemStandard.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Input.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/delete.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/stop.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/chain-link.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/refresh.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/italic-text.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/synchronize.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/show.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/workflow-tasks.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/org-chart.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/source-code.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/document-text.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Dialog.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Panel.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/BusyIndicator.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/MessageStrip.js', () => ({}))
vi.mock('@ui5/webcomponents-fiori/dist/IllustratedMessage.js', () => ({}))
vi.mock('@ui5/webcomponents-fiori/dist/illustrations/NoData.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/SegmentedButton.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/SegmentedButtonItem.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/MultiComboBox.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/MultiComboBoxItem.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/TextArea.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Table.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/TableRow.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/TableCell.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/TableHeaderRow.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/TableHeaderCell.js', () => ({}))
vi.mock('@ui5/webcomponents-fiori/dist/Wizard.js', () => ({}))
vi.mock('@ui5/webcomponents-fiori/dist/WizardStep.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/TabContainer.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Tab.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Select.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Option.js', () => ({}))
vi.mock('@ui5/webcomponents-fiori/dist/illustrations/NoEntries.js', () => ({}))

const { stub, wsHandlers } = vi.hoisted(() => ({
  stub: (name: string) => ({ default: { name, template: '<div />' } }),
  wsHandlers: {} as Record<string, (data: { drId?: number }) => void>,
}))
vi.mock('./DeliveryFlowView.vue', () => stub('DeliveryFlowView'))
vi.mock('./CpiTransportFlowView.vue', () => stub('CpiTransportFlowView'))
vi.mock('@/components/ResolvedTopologyPanel.vue', () => stub('ResolvedTopologyPanel'))
vi.mock('@/components/DrDriftBanner.vue', () => stub('DrDriftBanner'))
vi.mock('@/components/ArtifactOpTag.vue', () => stub('ArtifactOpTag'))
vi.mock('@/components/CodeCompareSelectionBar.vue', () => stub('CodeCompareSelectionBar'))
vi.mock('@/components/ConfirmDeleteDialog.vue', () => stub('ConfirmDeleteDialog'))
vi.mock('@/views/CodeCompareView.vue', () => stub('CodeCompareView'))

vi.mock('@/service/ws', () => ({
  wsClient: {
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
    on: (type: string, handler: (data: { drId?: number }) => void) => {
      wsHandlers[type] = handler
      return () => { delete wsHandlers[type] }
    },
  },
}))

vi.mock('@/composables/useAuth', () => ({ useAuth: () => ({ hasScope: () => true }) }))
vi.mock('@/composables/useUserCache', async () => {
  const { reactive } = await import('vue')
  const resolved = reactive({ creator: { id: 'creator', email: 'creator@example.com' } })
  return { useUserCache: () => ({
    resolved,
    getUserEmail: (id: string) => id,
    fetchUserInfo: vi.fn().mockResolvedValue(undefined),
  }) }
})

vi.mock('@/service/api', () => ({
  GetCpiTenants: vi.fn().mockResolvedValue([]),
  GetDeliveryRequest: vi.fn(),
  UpdateDeliveryRequest: vi.fn(),
  GetPackages: vi.fn().mockResolvedValue([]),
  GetPackageArtifacts: vi.fn().mockResolvedValue([]),
  GenerateTR: vi.fn(),
  DeleteDeliveryRequest: vi.fn(),
  TenantOps: () => ({}),
  SyncStatus: vi.fn(),
  DeleteOps: vi.fn(),
  InsertOps: vi.fn(),
  UpdateOps: vi.fn(),
  UaaEmailSearch: vi.fn().mockResolvedValue([]),
  RequestApprove: vi.fn(),
  Approve: vi.fn(),
  RefreshDrTopology: vi.fn(),
  GetDrDrift: vi.fn(),
  CurrentUser: vi.fn().mockResolvedValue({ id: 'approver', email: 'approver@example.com' }),
  CancelDeliveryRequest: vi.fn(),
  GetGitRepoConfig: vi.fn().mockResolvedValue({ enabled: false }),
}))

function makeDr(overrides: Partial<DeliveryRequest> = {}): DeliveryRequest {
  return {
    ID: 7,
    Name: 'dr-7',
    Description: '',
    JiraLink: '',
    AggregateStatus: 'WAITING_APPROVAL',
    ArtifactTenantOperations: [{
      ID: 70,
      TenantID: 1,
      ArtifactTechID: 'iflow-a',
      ArtifactVersion: '1.0.1',
      PackageID: 'pkg',
      TransportRequestNumber: '1001',
      RequestState: 'NOT_REQUESTED',
    }] as DeliveryRequest['ArtifactTenantOperations'],
    SourceTenant: { ID: 1, Name: 'src' } as DeliveryRequest['SourceTenant'],
    DeliveryRule: { ID: 3, Name: 'rule', SkipApprove: false } as DeliveryRequest['DeliveryRule'],
    resolvedTopology: {
      version: 1,
      origin: { topologyId: 10, topologyName: 'topo', revision: 2, generatedAt: '2026-12-14T00:00:00Z' },
      transportMode: 'TMS',
      stages: [{ name: 'src', role: 'SOURCE', members: [{ tenantId: 1, tenant: 'src' }] }],
      report: {},
    },
    contentSeq: 3,
    Approvers: [],
    ApprovedBy: '',
    ApprovedAt: '',
    CreatedBy: 'creator',
    UpdatedBy: 'creator',
    CreatedAt: '2026-12-14T00:00:00Z',
    UpdatedAt: '2026-12-14T00:00:00Z',
    Conditions: [],
    ...overrides,
  }
}

async function mountView() {
  const wrapper = mount(DeliveryRequestView, {
    props: { id: 7 },
    global: { mocks: { $router: { go: vi.fn() } } },
  })
  await flushPromises()
  return wrapper
}

async function pushDrUpdated() {
  vi.advanceTimersByTime(1000) // leave the 500ms refresh debounce window
  wsHandlers['dr-updated']?.({ drId: 7 })
  vi.advanceTimersByTime(300)
  await flushPromises()
}

describe('DeliveryRequestView approval binds to the reviewed content sequence (P2 Decision 6)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    ;(window as unknown as { $toast: unknown }).$toast = { success: vi.fn(), warning: vi.fn() }
    vi.mocked(GetDrDrift).mockResolvedValue({ computed: false, changes: [] } as never)
    vi.mocked(Approve).mockReset()
    vi.mocked(GetDeliveryRequest).mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('approves with the sequence loaded on first view', async () => {
    vi.mocked(GetDeliveryRequest).mockResolvedValue(makeDr({ contentSeq: 3 }))
    vi.mocked(Approve).mockResolvedValue(undefined as never)
    const wrapper = await mountView()

    expect(wrapper.find('.content-changed-notice').exists()).toBe(false)
    await wrapper.find('.approve-btn').trigger('click')
    await flushPromises()

    expect(Approve).toHaveBeenCalledWith(7, '', 3)
  })

  it('a background refresh that changes the content does not move the approved sequence', async () => {
    vi.mocked(GetDeliveryRequest)
      .mockResolvedValueOnce(makeDr({ contentSeq: 3 }))
      .mockResolvedValue(makeDr({ contentSeq: 4 }))
    const wrapper = await mountView()

    await pushDrUpdated()

    expect(wrapper.find('.content-changed-notice').exists()).toBe(true)
    expect(wrapper.find('.approve-btn').attributes('disabled')).toBe('true')

    // Even if a click gets through, the request carries the reviewed sequence and the
    // backend rejects it with 409; the view then reloads and asks for a new review.
    vi.mocked(Approve).mockRejectedValueOnce({ status: 409, message: 'content changed', data: { code: 'CONTENT_CHANGED' } })
    await wrapper.find('.approve-btn').trigger('click')
    await flushPromises()

    expect(Approve).toHaveBeenCalledWith(7, '', 3)
    expect(wrapper.text()).toContain('please review again before approving')
    expect(wrapper.find('.content-changed-notice').exists()).toBe(false)
  })

  it('acknowledging the change binds approval to the new sequence', async () => {
    vi.mocked(GetDeliveryRequest)
      .mockResolvedValueOnce(makeDr({ contentSeq: 3 }))
      .mockResolvedValue(makeDr({ contentSeq: 4 }))
    vi.mocked(Approve).mockResolvedValue(undefined as never)
    const wrapper = await mountView()
    await pushDrUpdated()

    await wrapper.find('.ack-content-btn').trigger('click')
    await flushPromises()

    expect(wrapper.find('.content-changed-notice').exists()).toBe(false)
    expect(wrapper.find('.approve-btn').attributes('disabled')).toBe('false')
    await wrapper.find('.approve-btn').trigger('click')
    await flushPromises()

    expect(Approve).toHaveBeenCalledWith(7, '', 4)
  })

  it('a background refresh without content changes shows no notice', async () => {
    vi.mocked(GetDeliveryRequest).mockResolvedValue(makeDr({ contentSeq: 3 }))
    const wrapper = await mountView()

    await pushDrUpdated()

    expect(GetDeliveryRequest).toHaveBeenCalledTimes(2)
    expect(wrapper.find('.content-changed-notice').exists()).toBe(false)
  })

  it('hides Refresh Topology when the drift can only be resolved by recreating the DR', async () => {
    vi.mocked(GetDeliveryRequest).mockResolvedValue(makeDr())
    const refreshButtons = (w: Awaited<ReturnType<typeof mountView>>) =>
      w.findAll('ui5-button').filter(b => b.text().includes('Refresh Topology'))

    const withMemberDrift = await mountView()
    expect(refreshButtons(withMemberDrift).length).toBeGreaterThan(0)
    withMemberDrift.unmount()

    vi.mocked(GetDrDrift).mockResolvedValue({
      computed: true,
      snapRevision: 2,
      nowRevision: 3,
      changes: [{ kind: 'SOURCE_TENANT_CHANGED', from: 'src', to: 'src-2' }],
    })
    const withSourceChange = await mountView()
    expect(refreshButtons(withSourceChange)).toHaveLength(0)
  })

  it('shows no review notice once the DR is approved', async () => {
    vi.mocked(GetDeliveryRequest)
      .mockResolvedValueOnce(makeDr({ contentSeq: 3 }))
      .mockResolvedValue(makeDr({ contentSeq: 3, ApprovedAt: '2026-12-14T01:00:00Z', ApprovedBy: 'approver', AggregateStatus: 'AWAITING_IMPORT' }))
    const wrapper = await mountView()

    await pushDrUpdated()

    expect(wrapper.find('.content-changed-notice').exists()).toBe(false)
    expect(wrapper.find('.approve-btn').exists()).toBe(false)
  })
})
