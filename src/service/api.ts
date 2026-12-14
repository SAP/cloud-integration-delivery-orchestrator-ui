import axios from 'axios'
import http from './http'
import type { AnsStatus, ApiEndpoint, Artifact, ArtifactTenantOperation, AppCount, BackfillTechIDResult, BootstrapJob, BootstrapPreview, CentralTmsContext, ConnectivityStatus, CpiTenant, CreateDeliveryRequestInput, CreateDRFromMismatchRequest, CreateDRFromMismatchResponse, DeliverOpRequest, DeliveryRequest, DeliveryRule, DrDriftReport, GenerateTRResponse, GitOwnerInfo, GitRepoConfig, GitRepoInfo, JiraConfig, LabelPlanResult, LabelUsage, NodeTransportRequest, OperationCondition, OperationsHistoryFilters, OperationsHistoryResponse, Package, PreviewDRResponse, RuntimeArtifact, TenantTopologyMembership, TmsExtensionOverview, TmsRoutesResponse, TmsView, TopologyDetail, TopologyDocument, TopologyPreview, TopologyRevisionInfo, TopologySummary, TransportNode, TransportRoute, TriggerResult, UpdateDeliveryRequestInput, UserInfo, VersionCompareIncludedPackage, VersionCompareResponse, VersionCompareSummaryItem } from './model'
import type { AggregateStatus, DeployState, ImportState, RequestState } from './statuses'

export const GetDrCounts = () => {
  return http.get('/api/v1/deliveryRequest/counts') as Promise<{ Total: number, StatusCounts: Record<string, number> }>
}

let currentUser: UserInfo | null = null
export const CurrentUser = async () => {
  if (currentUser) return currentUser
  const { data } = await axios.get('/user-api/currentUser')  
  return currentUser = data
}

export const GetCPIApiEndpoints = () => {
  return http.get('/api/v1/destinations') as Promise<ApiEndpoint[]>
}

export const GetTransportNodes = () => {
  return http.get('/api/v1/tms/nodes') as Promise<TransportNode[]>
}
export const GetTransportRequests = (node_id: number | string) => {
  return http.get('/api/v1/tms/trs', {
    params: { transportNode: node_id }
  }) as Promise<NodeTransportRequest[]>
}

export const GetTransportRoutes = () => {
  return http.get('/api/v1/tms/routes') as Promise<TransportRoute[]>
}


export const GetPackages = (tenantId: number | string) => {
  return http.get('/api/v1/tanant/packages', {
    params: { tenant: tenantId }
  }) as Promise<Package[]>
}

export const GenerateTR = (tenantId: number, deliveryRequestID: number, artifactOperationIDs: number[]) => {
  return http.post(`/api/v1/cpiTenant/${tenantId}/generateTR`, {
    deliveryRequestID,
    artifactOperationIDs,
  }) as Promise<GenerateTRResponse>
}

export interface PackageArtifactsResult {
  packageId: string
  artifacts: Artifact[]
  error?: string
}

export const GetPackageArtifactsBatch = (tenantId: string, packageIds: string[]) => {
  return http.get('/api/v1/tenant/packages/artifacts', {
    params: { tenant: tenantId, packages: packageIds.join(',') }
  }) as Promise<PackageArtifactsResult[]>
}

export const GetPackageArtifacts = async (tenantId: string, packageId: string): Promise<Artifact[]> => {
  const results = await GetPackageArtifactsBatch(tenantId, [packageId])
  const r = results?.[0]
  if (r?.error) throw new Error(r.error)
  return r?.artifacts ?? []
}

export const GetRuntimeArtifacts = (tenantId: string) => {
  return http.get('/api/v1/tenant/runtime', {
    params: { tenant: tenantId }
  }) as Promise<RuntimeArtifact[]>
}

export const GetCpiTenants = () => {
  return http.get('/api/v1/cpiTenant') as Promise<CpiTenant[]>
}

export const GetCpiTenant = (id: number) => {
  return http.get(`/api/v1/cpiTenant/${id}`) as Promise<CpiTenant>
}


export const UpsertCpiTenant = (tenant: CpiTenant) => {
  // if backend treats ID=0 (or absence) as create
  return http.post('/api/v1/cpiTenant', tenant) as Promise<CpiTenant>
}

export const DeleteCpiTenant = (id: number) => {
  return http.delete(`/api/v1/cpiTenant/${id}`)
}

// --- RFC 032 P1: delivery topologies ---

export const GetTopologies = () => {
  return http.get('/api/v1/deliveryTopology') as Promise<TopologySummary[]>
}

export const GetTopology = (id: number) => {
  return http.get(`/api/v1/deliveryTopology/${id}`) as Promise<TopologyDetail>
}

export const GetTopologyTmsView = (id: number) => {
  return http.get(`/api/v1/deliveryTopology/${id}/tmsView`, { silentError: true } as any) as Promise<TmsView>
}

export const GetTopologyRevisions = (id: number) => {
  return http.get(`/api/v1/deliveryTopology/${id}/revisions`) as Promise<TopologyRevisionInfo[]>
}

// Returns raw YAML (raw: no JSON unwrapping); errors still go through the interceptor.
export const ExportTopologyYaml = (id: number, revision?: number) => {
  return http.get(`/api/v1/deliveryTopology/${id}/export`, {
    params: revision ? { revision } : undefined,
    responseType: 'text',
    raw: true,
  }) as Promise<string>
}

// Create one topology from a single YAML document. Errors are returned inline
// (silentError) so the import dialog can show the violations.
export const CreateTopologyYaml = (yaml: string, dryRun: boolean) => {
  return http.post('/api/v1/deliveryTopology', yaml, {
    params: { dryRun },
    headers: { 'Content-Type': 'application/yaml' },
    silentError: true,
  }) as Promise<{ dryRun: boolean; result: TopologyPreview }>
}

export const UpdateTopologyYaml = (id: number, baseRevision: number, yaml: string, dryRun: boolean) => {
  return http.put(`/api/v1/deliveryTopology/${id}`, yaml, {
    params: { baseRevision, dryRun },
    headers: { 'Content-Type': 'application/yaml' },
    silentError: true,
  }) as Promise<{ dryRun: boolean; result: TopologyPreview }>
}

export const CreateTopologyDocument = (doc: TopologyDocument, dryRun: boolean) => {
  return http.post('/api/v1/deliveryTopology', doc, {
    params: { dryRun },
    silentError: true,
  }) as Promise<{ dryRun: boolean; result: TopologyPreview }>
}

export const UpdateTopologyDocument = (id: number, baseRevision: number, doc: TopologyDocument, dryRun: boolean) => {
  return http.put(`/api/v1/deliveryTopology/${id}`, doc, {
    params: { baseRevision, dryRun },
    silentError: true,
  }) as Promise<{ dryRun: boolean; result: TopologyPreview }>
}

export const DeleteTopology = (id: number) => {
  return http.delete(`/api/v1/deliveryTopology/${id}`)
}

export const GetLabelUsage = () => {
  return http.get('/api/v1/cpiTenant/labels') as Promise<LabelUsage[]>
}

export const GetTenantTopologies = (tenantId: number) => {
  return http.get(`/api/v1/cpiTenant/${tenantId}/topologies`) as Promise<TenantTopologyMembership[]>
}

export const PlanTenantLabels = (tenantId: number, labels: Record<string, string>) => {
  return http.post(`/api/v1/cpiTenant/${tenantId}/labels/plan`, { labels }, { silentError: true }) as Promise<LabelPlanResult>
}

export const ApplyTenantLabels = (tenantId: number, labels: Record<string, string>, confirm: boolean) => {
  return http.put(`/api/v1/cpiTenant/${tenantId}/labels`, { labels, confirm }, { silentError: true }) as Promise<LabelPlanResult>
}

export const GetDeliveryRules = () => {
  return http.get('/api/v1/deliveryRule') as Promise<DeliveryRule[]>
}
export const GetDeliveryRule = (id: number) => {
  return http.get(`/api/v1/deliveryRule/${id}`) as Promise<DeliveryRule>
}
export const UpsertDeliveryRule = (rule: DeliveryRule) => {
  // will create a new rule if ID is 0
  return http.post('/api/v1/deliveryRule', rule) as Promise<DeliveryRule>
}

export const DeleteDeliveryRule = (id: number) => {
  return http.delete(`/api/v1/deliveryRule/${id}`)
}


// DeliveryRequest CRUD
export const GetDeliveryRequests = (page = 1, pageSize = 20, statuses?: string[]) => {
  const params: Record<string, unknown> = { page, pageSize }
  if (statuses && statuses.length > 0) params.status = statuses.join(',')
  return http.get('/api/v1/deliveryRequest', { params }) as Promise<{ items: DeliveryRequest[], total: number, page: number, pageSize: number }>
}

export const GetDeliveryRequest = (id: Number) => {
  return http.get(`/api/v1/deliveryRequest/${id}`) as Promise<DeliveryRequest>
}

export const CreateDeliveryRequest = (req: CreateDeliveryRequestInput) => {
  return http.post('/api/v1/deliveryRequest', req) as Promise<DeliveryRequest>
}

export const UpdateDeliveryRequest = (req: UpdateDeliveryRequestInput) => {
  return http.put(`/api/v1/deliveryRequest`, req) as Promise<DeliveryRequest>
}

export const RefreshDrTopology = (drID: number): Promise<DeliveryRequest> => {
  return http.post(`/api/v1/deliveryRequest/${drID}/refreshTopology`) as Promise<DeliveryRequest>
}

export const GetDrDrift = (drID: number): Promise<DrDriftReport> => {
  return http.get(`/api/v1/deliveryRequest/${drID}/drift`, { silentError: true } as any) as Promise<DrDriftReport>
}

export const DeleteDeliveryRequest = (id: number) => {
  return http.delete(`/api/v1/deliveryRequest/${id}`)
}

export const CancelDeliveryRequest = (deliveryRequestID: number, reason: string) => {
  return http.post('/api/v1/deliveryRequest/cancel', { deliveryRequestID, reason })
}

// Placeholder endpoints for artifact import / deploy operations.
// Adjust paths & payloads once backend contract is finalized.
export const ImportArtifactsToNode = (
  deliveryRequestId: number,
  nodeId: number,
  artifacts: { id: string; version: string }[]
) => {
  return http.post(`/api/v1/deliveryRequest/${deliveryRequestId}/import`, {
    nodeId,
    artifacts
  })
}

export const DeployArtifactsToNode = (
  deliveryRequestId: number,
  nodeId: number,
  artifacts: { id: string; version: string }[]
) => {
  return http.post(`/api/v1/deliveryRequest/${deliveryRequestId}/deploy`, {
    nodeId,
    artifacts
  })
}

export const CheckArtifactNodeStatus = (artifacts: Artifact[]) => {
  return http.post('/api/v1/tms/artifactStatus', { artifacts }) as Promise<Artifact[]>;
}

export const ImportOps = (opIDs: number[], tenant: number, drID: number) => {
  const req: DeliverOpRequest ={
    opIDs: opIDs,
    targetTenant: tenant,
    deliveryRequestID: drID
  }
  return http.post(`/api/v1/deliveryRequest/import`, req)
}

export const DeployOps = (opIDs: number[], tenant: number, drID: number) => {
  const req: DeliverOpRequest ={
    opIDs: opIDs,
    targetTenant: tenant,
    deliveryRequestID: drID
  }
  return http.post(`/api/v1/deliveryRequest/deploy`, req)
}

// batch delete, avoid to use delete method, since there is no body support in delete method
export const DeleteOps = (drID: number, opIDs: number[]) => {
  if (opIDs.length === 0) return
  return http.post(`/api/v1/deliveryRequest/deleteOps`, {opIds: opIDs, deliveryRequestID: drID})
}

export const InsertOps = (drID: number, ops: ArtifactTenantOperation[]): Promise<ArtifactTenantOperation[]> => {
  if (ops.length === 0) return Promise.resolve([])
  return http.post(`/api/v1/deliveryRequest/insertOps`, {ops: ops, deliveryRequestID: drID})
}
export const UpdateOps = (drID: number, ops: ArtifactTenantOperation[]): Promise<ArtifactTenantOperation[]> => {
  if (ops.length === 0) return Promise.resolve([])
  const items = ops.map(op => ({
    ID: op.ID,
    TransportRequestNumber: op.TransportRequestNumber,
    SkipDeploy: op.SkipDeploy,
  }))
  return http.put(`/api/v1/deliveryRequest/updateOps`, {ops: items, deliveryRequestID: drID})
}
export const SyncStatus = (drID: number) => {
  return http.post(`/api/v1/deliveryRequest/syncState/${drID}`)
}
// UAA user search by email
export const UaaEmailSearch = (query: string) => {
  return http.get(`/api/v1/uaa/search/${query}`) as Promise<UserInfo[]>
}

export const UaaUserInfo = (userId: string) => {
  return http.get(`/api/v1/uaa/id/${userId}`) as Promise<UserInfo>
}

// approve delivery request
export const RequestApprove = (drID: number, approvers: string[], comment: string|'') => {
  return http.post(`/api/v1/deliveryRequest/requestApproval`, 
    {approvers: approvers, deliveryRequestID: drID, comment: comment})
}

export const Approve = (drID: number, comment: string | [], contentSeq: number): Promise<DeliveryRequest> => {
  return http.post('/api/v1/deliveryRequest/approve', {
    deliveryRequestId: drID,
    comment,
    contentSeq,
  })
}

// --- Version Compare ---

export const TriggerVersionCompare = (ruleId: number) => {
  return http.post(`/api/v1/deliveryRule/${ruleId}/versionCompare/trigger`) as Promise<TriggerResult>
}

export const QueryVersionCompare = (ruleId: number, params?: {
  packageIDs?: string
  designTime?: boolean
  runTime?: boolean
  mismatchOnly?: boolean
}) => {
  return http.get(`/api/v1/deliveryRule/${ruleId}/versionCompare`, {
    params: {
      packageIDs: params?.packageIDs,
      designTime: params?.designTime !== undefined ? String(params.designTime) : undefined,
      runTime: params?.runTime !== undefined ? String(params.runTime) : undefined,
      mismatchOnly: params?.mismatchOnly ? 'true' : undefined,
    }
  }) as Promise<VersionCompareResponse>
}

export const GetVersionCompareSummary = () => {
  return http.get('/api/v1/versionCompare/summary') as Promise<VersionCompareSummaryItem[]>
}

export const GetVersionCompareCounts = () => {
  return http.get('/api/v1/versionCompare/counts') as Promise<AppCount>
}

export const GetIncludedPackages = () => {
  return http.get('/api/v1/versionCompare/includedPackages') as Promise<{ packages: VersionCompareIncludedPackage[] }>
}

export const UpdateIncludedPackages = (packages: { packageID: string; description: string }[]) => {
  return http.put('/api/v1/versionCompare/includedPackages', { packages }) as Promise<{ packages: VersionCompareIncludedPackage[] }>
}

export const PreviewDRFromMismatch = (ruleId: number) => {
  return http.get(`/api/v1/deliveryRule/${ruleId}/versionCompare/previewDR`) as Promise<PreviewDRResponse>
}

export const CreateDRFromMismatch = (ruleId: number, req: CreateDRFromMismatchRequest) => {
  return http.post(`/api/v1/deliveryRule/${ruleId}/versionCompare/createDR`, req, { silentError: true }) as Promise<CreateDRFromMismatchResponse>
}

export const AdhocVersionCompare = (tenantIDs: number[]) => {
  return http.post('/api/v1/versionCompare/adhoc', { tenantIDs }) as Promise<VersionCompareResponse>
}

// --- Bootstrap ---

export const PreviewBootstrap = (tenantId: number, cfToken: string) => {
  return http.post(`/api/v1/cpiTenant/${tenantId}/bootstrap/preview`, { cfToken }) as Promise<BootstrapPreview>
}

export const ApplyBootstrap = (tenantId: number, cfToken: string) => {
  return http.post(`/api/v1/cpiTenant/${tenantId}/bootstrap/apply`, { cfToken }) as Promise<{ jobId: number }>
}

export const GetBootstrapStatus = (tenantId: number) => {
  return http.get(`/api/v1/cpiTenant/${tenantId}/bootstrap/status`) as Promise<BootstrapJob>
}

export const SaveCfIdentity = (tenantId: number, payload: { cfApiEndpoint: string; cfOrg: string; cfSpace: string; cfToken: string }) => {
  return http.put(`/api/v1/cpiTenant/${tenantId}/cfIdentity`, payload) as Promise<{ tenantId: number }>
}

export const ExchangeCfPasscode = (cfApiEndpoint: string, passcode: string) => {
  return http.post('/api/v1/cf/token', { cfApiEndpoint, passcode }) as Promise<{ accessToken: string }>
}

export const ListCfOrgs = (cfApiEndpoint: string, cfToken: string) => {
  return http.post('/api/v1/cf/orgs', { cfApiEndpoint, cfToken }) as Promise<{ guid: string; name: string }[]>
}

export const ListCfSpaces = (cfApiEndpoint: string, cfToken: string, orgGuid: string) => {
  return http.post('/api/v1/cf/spaces', { cfApiEndpoint, cfToken, orgGuid }) as Promise<{ guid: string; name: string }[]>
}

export const RetryBootstrap = (tenantId: number, cfToken: string) => {
  return http.post(`/api/v1/cpiTenant/${tenantId}/bootstrap/retry`, { cfToken }) as Promise<{ jobId: number }>
}

export const ResetBootstrap = (tenantId: number) => {
  return http.post(`/api/v1/cpiTenant/${tenantId}/bootstrap/reset`, {}) as Promise<{ tenantId: number }>
}

// --- TMS Extension (RFC 032 P0) ---

export const GetTmsExtension = (tenantId: number) => {
  return http.get(`/api/v1/cpiTenant/${tenantId}/tms-extension`) as Promise<TmsExtensionOverview>
}

export const SelectTmsNode = (tenantId: number, payload: { nodeId: number; nodeName: string }) => {
  return http.post(`/api/v1/cpiTenant/${tenantId}/tms-extension/node`, payload) as Promise<void>
}

export const GetTmsExtensionRoutes = (tenantId: number) => {
  return http.get(`/api/v1/cpiTenant/${tenantId}/tms-extension/routes`) as Promise<TmsRoutesResponse>
}

export const PreviewTmsExtension = (tenantId: number, cfToken: string) => {
  return http.post(`/api/v1/cpiTenant/${tenantId}/tms-extension/preview`, { cfToken }) as Promise<BootstrapPreview>
}

export const ApplyTmsExtension = (tenantId: number, cfToken: string) => {
  return http.post(`/api/v1/cpiTenant/${tenantId}/tms-extension/apply`, { cfToken }) as Promise<{ jobId: number }>
}

export const ResetTmsExtension = (tenantId: number) => {
  return http.post(`/api/v1/cpiTenant/${tenantId}/tms-extension/reset`, {}) as Promise<void>
}

// --- Central TMS Context ---

export const GetCentralTmsContext = () => {
  return http.get('/api/v1/centralTmsContext') as Promise<CentralTmsContext>
}

export const UpsertCentralTmsContext = (payload: Partial<CentralTmsContext>) => {
  // silentError: the caller handles failures inline (e.g. the optimistic
  // TMS_CONFIG_CHANGED conflict) instead of the global toast.
  return http.put('/api/v1/centralTmsContext', payload, { silentError: true }) as Promise<CentralTmsContext & { affectedTenants: number }>
}

// --- Jira Config ---

export const GetJiraConfig = () => {
  return http.get('/api/v1/system/jiraConfig') as Promise<JiraConfig>
}

export const UpdateJiraConfig = (payload: { destinationName: string; enabled: boolean }) => {
  return http.put('/api/v1/system/jiraConfig', payload) as Promise<JiraConfig>
}

export const TestJiraConnection = () => {
  return http.post('/api/v1/system/jiraConfig/test', {}) as Promise<{ name: string; type: string; status: string; message?: string }>
}

// --- ANS Status ---

export const GetAnsStatus = () => {
  return http.get('/api/v1/system/ansStatus') as Promise<AnsStatus>
}

export const TestAnsConnection = () => {
  return http.post('/api/v1/system/ansStatus/test', {}) as Promise<{ name: string; type: string; status: string; message?: string }>
}

// --- Git Repository Config ---

export const GetGitRepoConfig = () => {
  return http.get('/api/v1/system/gitRepoConfig') as Promise<GitRepoConfig>
}

export const GetGitProviders = () => {
  return http.get('/api/v1/system/gitRepoConfig/providers') as Promise<string[]>
}

export const UpsertGitRepoConfig = (config: GitRepoConfig) => {
  return http.put('/api/v1/system/gitRepoConfig', config) as Promise<{ config: GitRepoConfig; warning?: string }>
}

export const TestGitRepoConnection = () => {
  return http.post('/api/v1/system/gitRepoConfig/test', {}) as Promise<{ status: string; message: string }>
}

export const GetGitOwners = (provider: string, destinationName: string) => {
  return http.get('/api/v1/system/gitRepoConfig/owners', { params: { provider, destinationName } }) as Promise<GitOwnerInfo[]>
}

export const GetGitRepos = (provider: string, destinationName: string, owner: string, ownerType: string) => {
  return http.get('/api/v1/system/gitRepoConfig/repos', { params: { provider, destinationName, owner, ownerType } }) as Promise<GitRepoInfo[]>
}

// --- GitHub App auth ---

// Starts the App manifest flow. Returns the GitHub postUrl (already carrying ?state=), the
// manifest JSON to POST, and the state nonce. The caller submits a hidden form to postUrl.
export const StartGitAppManifest = (githubUrl: string, accountType: 'user' | 'org', org: string) => {
  return http.get('/api/v1/system/gitApp/manifest', { params: { githubUrl, accountType, org } }) as Promise<{ postUrl: string; manifest: string; state: string }>
}

// App-mode read-back: lists exactly the repos the installation was granted. 409 while the App is
// registered but not yet installed — silentError lets the caller drive the install-guidance UI.
export const GetGitAppRepos = () => {
  return http.get('/api/v1/system/gitApp/repos', { silentError: true } as never) as Promise<GitRepoInfo[]>
}

// Install-pending helper: returns the settings-install deep-link for a registered-but-not-yet-
// installed App, so the card can render a "Finish installing on GitHub" link. silentError so a
// non-pending state (already installed / not registered) is ignored quietly by the caller.
export const GetGitAppInstallUrl = () => {
  return http.get('/api/v1/system/gitApp/installUrl', { silentError: true } as never) as Promise<{ installUrl: string }>
}

// Exit mechanism: uninstalls the installation, deletes the auto-created destination, and unbinds
// the config. Returns the App's Advanced-settings deep-link so the admin can finish the UI-only
// App-registration deletion on GitHub.
export const DisconnectGitApp = () => {
  return http.delete('/api/v1/system/gitApp') as Promise<{ advancedUrl: string; message: string }>
}

// --- Git Sync Snapshots ---

export interface SnapshotFileEntry {
  path: string
  content?: string
  isBinary: boolean
  size: number
}

export interface SnapshotFilesResponse {
  snapshotId: number
  artifactId: string
  version: string
  tenant: string
  files: SnapshotFileEntry[]
}

export interface GitSnapshot {
  ID: number
  artifactId: string
  version: string
  cpiTenantId: number
  status: 'pending' | 'completed' | 'failed' | 'not_found'
  triggeredAt: string
  completedAt?: string
  error?: string
  commitSHA?: string
  commitUrl?: string
}

export const GetGitSnapshots = async (artifactId: string, tenantId: number): Promise<GitSnapshot[]> => {
  const data = await (http.get('/api/v1/gitSync/snapshots', { params: { artifactId, tenantId } }) as Promise<GitSnapshot[] | null>)
  return data ?? []
}

export const GetSnapshotFiles = async (snapshotId: number): Promise<SnapshotFilesResponse> => {
  // silentError: Code Compare handles read failures inline (per-side banner /
  // orphan Re-sync button), so suppress the duplicate global toast.
  const data = await (http.get(`/api/v1/gitSync/snapshots/${snapshotId}/files`, { silentError: true }) as Promise<SnapshotFilesResponse | null>)
  const resp = data ?? { snapshotId, artifactId: '', version: '', tenant: '', files: [] }
  resp.files = resp.files ?? []
  return resp
}

export const TriggerGitSync = (payload: { artifactId: string; cpiTenantId: number; artifactType: string; packageId: string }) => {
  return http.post('/api/v1/gitSync/trigger', payload) as Promise<void>
}

// InvalidateGitSnapshot marks a completed-but-orphaned snapshot as failed so the
// existing failed→pending re-sync path can rebuild it against the current repo
// (RFC 010 · 13). Used by Code Compare's Re-sync recovery on SNAPSHOT_ORPHANED.
export const InvalidateGitSnapshot = (snapshotId: number) => {
  return http.post(`/api/v1/gitSync/snapshots/${snapshotId}/invalidate`, {}) as Promise<void>
}

export const CheckConnectivityDatabase = () => {
  return http.get('/api/v1/system/connectivity/database') as Promise<ConnectivityStatus>
}

export const CheckConnectivityTMS = () => {
  return http.get('/api/v1/system/connectivity/tms') as Promise<ConnectivityStatus>
}

export const CheckConnectivityTenants = () => {
  return http.get('/api/v1/system/connectivity/tenants') as Promise<ConnectivityStatus[]>
}

export const GetDatabaseInfo = () => {
  return http.get('/api/v1/system/database/info') as Promise<{ host: string; port: string; dbName: string; status: string }>
}

export const BackfillTechIDs = (dryRun = false, tenant?: number) => {
  return http.post('/api/v1/system/backfill-tech-id', null, {
    params: {
      ...(dryRun && { dryRun: 'true' }),
      ...(tenant ? { tenant } : {}),
    }
  }) as Promise<BackfillTechIDResult>
}

// --- Operations History ---

export const GetOperationsHistory = (params: Record<string, any>) => {
  return http.get('/api/v1/operations/history', {
    params,
    paramsSerializer: (p: any) => {
      const parts: string[] = []
      for (const [key, val] of Object.entries(p)) {
        if (Array.isArray(val)) {
          val.forEach(v => parts.push(`${key}=${encodeURIComponent(v)}`))
        } else if (val !== undefined && val !== null) {
          parts.push(`${key}=${encodeURIComponent(String(val))}`)
        }
      }
      return parts.join('&')
    }
  }) as Promise<OperationsHistoryResponse>
}

export const GetOperationsHistoryFilters = () => {
  return http.get('/api/v1/operations/history/filters') as Promise<OperationsHistoryFilters>
}

export const GetOperationConditions = (opId: number) => {
  return http.get(`/api/v1/operationConditions/${opId}`) as Promise<OperationCondition[]>
}

// Cpi tenant operations mapping
export const TenantOps = (ops: ArtifactTenantOperation[]) => {
  const tenantToOps: {[key: number] : {[key: string]: ArtifactTenantOperation}} = {}  // cpi tenant ID - map[trNumber]ArtifactTenantOperation
  ops.forEach(op => {
    const tenantId = op.Tenant!.ID
    tenantToOps[tenantId] = tenantToOps[tenantId] || {}
    const trNumber = (op.TransportRequestNumber ?? 0) as string
    tenantToOps[tenantId][trNumber] = op
  })

  return tenantToOps
}

export const DeriveArtifactOpAgg = (op: ArtifactTenantOperation) => {
  if (op.DeployState !== 'NOT_STARTED') return op.DeployState
  if (op.ImportState !== 'NOT_STARTED') return op.ImportState
  if (op.RequestState !== 'NOT_REQUESTED') return op.RequestState
  return 'NOT_REQUESTED'
}

// derive aggregate status of a cpi tenant based on its artifact operations
export const DeriveNodeAgg = (ops: ArtifactTenantOperation[]): AggregateStatus => {
  if (ops.length === 0) return 'UNKNOWN'

  // Collect state sets
  const requestStates = ops.map(op => op.RequestState).filter(Boolean) as RequestState[]
  const importStates = ops.map(op => op.ImportState).filter(Boolean) as ImportState[]
  const deployStates = ops.map(op => op.DeployState).filter(Boolean) as DeployState[]

  const any = <T>(arr: T[], v: T[]) => arr.some(s => v.includes(s))
  const all = <T>(arr: T[], v: T[]) => arr.length > 0 && arr.every(s => v.includes(s))

  // 1. Request phase error overrides others
  if (any(requestStates, ['FAILED'])) return 'Error'

  // 2. Import failures / progress / completion (import failure has higher priority than deploy failure)
  if (any(importStates, ['FAILED'])) return 'IMPORT_FAILED'
  if (any(importStates, ['IN_PROGRESS'])) return 'IMPORTING'
  if (any(importStates, ['QUEUED'])) return 'AWAITING_IMPORT'

  // 3. Deployment failures / progress / completion
  if (any(deployStates, ['FAILED'])) return 'DEPLOY_FAILED'
  if (all(deployStates, ['COMPLETE', 'DEPLOY_DISABLED'])) return 'DEPLOYED'
  if (any(deployStates, ['IN_PROGRESS'])) return 'DEPLOYING'
  if (all(deployStates, ['QUEUED'])) return 'AWAITING_DEPLOY'

  // 4. Import completed, but deploy not started yet
  if (all(importStates, ['COMPLETE', 'IMPORT_DISABLED']) && all(deployStates, ['NOT_STARTED', 'DEPLOY_DISABLED'])) {
    return 'AWAITING_DEPLOY'
  }
  // 5. Import completed with mixed deploy states (QUEUED mixed with other states)
  if (all(importStates, ['COMPLETE', 'IMPORT_DISABLED']) && deployStates.length > 0) {
    return 'IMPORTED'
  }

  // 6. Awaiting import / pending transport request readiness
  const allRequestsReady = requestStates.length > 0 && all(requestStates, ['READY'])
  if (allRequestsReady) return 'AWAITING_IMPORT'
  if (any(requestStates, ['REQUESTING', 'NOT_REQUESTED'])) return 'PENDING'

  return 'UNKNOWN'
}

// Aggregate multiple tenant states into a single group state.
// The group reflects the "bottleneck": error/failure states surface first,
// then the least-progressed lifecycle stage among all tenants.
export const DeriveGroupAgg = (tenantStates: AggregateStatus[]): AggregateStatus => {
  if (tenantStates.length === 0) return 'UNKNOWN'

  // Priority: error states first, then lifecycle order (earliest stage = highest priority).
  const order: AggregateStatus[] = [
    'Error',
    'DEPLOY_FAILED',
    'IMPORT_FAILED',
    'CANCELED',
    'PENDING',
    'WAITING_APPROVAL',
    'AWAITING_IMPORT',
    'IMPORTING',
    'IMPORTED',
    'AWAITING_DEPLOY',
    'DEPLOYING',
    'DEPLOYED',
    'UNKNOWN',
  ]
  const rank = (s: AggregateStatus) => {
    const idx = order.indexOf(s)
    return idx === -1 ? order.length : idx
  }

  return tenantStates.reduce((acc, cur) => rank(cur) < rank(acc) ? cur : acc)
}

import dagre from '@dagrejs/dagre'
import {type Edge, type Node } from '@vue-flow/core'


export function layoutNodes(nodes: Node[], edges: Edge[], direction: 'LR' | 'TB' = 'LR'): {nodes: Node[], edges: Edge[], height: number, width: number} {
  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: direction })
  g.setDefaultEdgeLabel(() => ({}))

  nodes.forEach((node) => {g.setNode(node.id, { width: Number(node?.width ?? 0), height: Number(node?.height ?? 0) })})

  edges.forEach((edge) => {g.setEdge(edge.source, edge.target)})

  dagre.layout(g)
  return {
    nodes: nodes.map(n => ({
      ...n,
      position: { x: g.node(n.id).x, y: g.node(n.id).y }
    })),
    edges: edges,
    height: g.graph().height ?? 0,
    width: g.graph().width ?? 0,
  }
}
