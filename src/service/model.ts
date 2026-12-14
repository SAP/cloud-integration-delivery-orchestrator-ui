import type { RequestState, ImportState, DeployState, AggregateStatus, ConditionType } from "./statuses"

// Represents the per-tenant lifecycle operation of an artifact within a delivery request.
export interface ArtifactTenantOperation {
  ID: number
  CreatedAt: string
  UpdatedAt: string
  DeletedAt?: string | null

  DeliveryRequestID: number

  // Artifact identity fields — flattened (RFC-015). ArtifactID/Artifact kept for
  // backward-compat read of existing responses; new ops must send flat fields.
  ArtifactID?: number
  Artifact?: Artifact

  ArtifactTechID: string
  ArtifactVersion: string
  ArtifactName: string
  ArtifactType: string
  PackageID: string
  PackageName: string
  PackageVersion: string

  TenantID: number
  Tenant: CpiTenant

  TransportRequestNumber: string
  TrError?: string  // non-empty when RequestState = TR_FAILED

  // Lifecycle states (backend enum/string values: RequestState / ImportState / DeployState)
  RequestState: RequestState
  ImportState: ImportState
  DeployState: DeployState

  SkipDeploy: boolean

  LastError: string
  RetryCountImport: number
  RetryCountDeploy: number
  NextRetryAt?: string | null

  // Raw condition/action bytes (backend []byte). Treat as base64 or JSON string.
  Conditions: string

  // CAS cache fields — passed at InsertOps time so backend can skip CAS lookup during TR generation
  CasArtifactGUID?: string
  CasPackageResourceID?: string
  CasArtifactExportable?: boolean
}

export interface CreateDeliveryRequestInput {
  Name: string
  Description?: string
  JiraLink?: string
  DeliveryRuleID: number
}

export interface UpdateDeliveryRequestInput {
  ID: number
  Name: string
  Description?: string
  JiraLink?: string
  DeliveryRuleID?: number
}

export interface DeliveryRequest {
  ID:             number;
  Name:           string;
  Description:    string;
  JiraLink:       string;
  AggregateStatus: AggregateStatus;  // overall status
  ArtifactTenantOperations:ArtifactTenantOperation[];
  SourceTenant:   CpiTenant;   // mandatory
  DeliveryRule:   DeliveryRule;
  resolvedTopology?: ResolvedTopology | null;
  contentSeq?:    number;
  Approvers:      string[]; // user_ids
  ApprovedBy:     string; // 
  ApprovedAt:     string;
  CreatedBy:      string;
  UpdatedBy:      string;
  CreatedAt:      string;
  UpdatedAt:      string;
  Conditions:     Condition[];
}

export interface Condition {
  ID: number
  CreatedAt: string
  DeliveryRequestID: number
  ArtifactTenantOperationID: number
  State: ConditionType
  Message: string
  Timestamp: string
}

export type TenantLifecycleState = 'draft' | 'configured' | 'readying' | 'ready'
export type PrerequisiteStatus = 'missing' | 'ready' | 'failed' | 'registering'
export type BootstrapJobState = 'running' | 'waiting_user_action' | 'partially_applied' | 'failed' | 'finished'
export type BootstrapJobType = 'preview' | 'apply' | 'retry'
export type BootstrapFailureType = 'waiting_user_action' | 'permission_blocked' | 'remote_system_error' | 'config_mismatch' | ''
export type BootstrapLayer = 'BASE' | 'TMS' | ''

// RFC 032 P0: TMS Extension State
export type TmsExtensionState = 'not_started' | 'node_confirmed' | 'bootstrapping' | 'bootstrapped'

export interface CpiTenant {
  ID: number
  Name: string
  // RFC 032 P1: free-form labels matched by topology stage selectors
  Labels?: Record<string, string> | null

  // CF identity fields
  CfApiEndpoint: string
  CfOrg: string
  CfSpace: string

  // Base bootstrap lifecycle
  LifecycleState: TenantLifecycleState
  BlockingReason: string
  PirApiStatus: PrerequisiteStatus
  PirApiDestinationName: string
  PirApiUrl: string

  // TMS extension (RFC 032 P0)
  TmsExtensionState: TmsExtensionState
  TmsBlockingReason: string
  CasApplicationStatus: PrerequisiteStatus
  CasStandardStatus: PrerequisiteStatus
  CloudIntegrationDestStatus: PrerequisiteStatus
  ContentAssemblyDestStatus: PrerequisiteStatus
  TransportManagementDestStatus: PrerequisiteStatus
  TmsSourceNodeID: number
  TmsSourceNodeName: string
  CasEngineDestinationName: string

  // Deprecated: superseded by TmsExtensionState
  TmsNodeRegistrationStatus: PrerequisiteStatus

  CreatedAt: string
  UpdatedAt: string
  CreatedBy: string
  UpdatedBy: string
}

// --- Bootstrap types ---

export interface BootstrapInspection {
  spaceAccessible: boolean
  hasSpaceDeveloperRole: boolean
  missingItems: string[]
  permissionIssues: string[]
  waitingUserAction: string[]
}

export interface BootstrapPreview {
  tenantId: number
  inspection: BootstrapInspection
}

export interface BootstrapJob {
  ID: number
  CreatedAt: string
  UpdatedAt: string
  CpiTenantID: number
  Layer: BootstrapLayer
  JobType: BootstrapJobType
  State: BootstrapJobState
  CurrentStep: string
  FailureType: BootstrapFailureType
  ErrorDetail: string
  MissingPrerequisites: string[] | null
  PermissionFindings: string[] | null
  CredentialActions: { destinationName: string; actionType: string }[] | null
  StartedAt: string
  EndedAt: string | null
}

// --- TMS extension types (RFC 032 P0) ---

export interface TmsExtensionOverview {
  tmsExtensionState: TmsExtensionState
  tmsBlockingReason: string
  available: boolean
  availabilityReason: string
  nodeName: string
  nodeId: number
  casApplicationStatus: PrerequisiteStatus
  casStandardStatus: PrerequisiteStatus
  cloudIntegrationDestStatus: PrerequisiteStatus
  contentAssemblyDestStatus: PrerequisiteStatus
  transportManagementDestStatus: PrerequisiteStatus
  latestJob: BootstrapJob | null
}

export interface TmsRoutesResponse {
  nodeName: string
  routes: TransportRoute[]
}

// --- Central TMS Context ---

export interface CentralTmsContext {
  ID: number
  TmsApiDestinationName: string
  LastValidatedAt: string | null
  TmsApiEndpoint?: string
}


export interface TransportGroup {
  ID: number
  Name: string
  Description: string
  TransportNodes: TransportNode[]
  DeployEndpoints: string[]
  CreatedBy: string
}

// api endpoints, including tms, cpi
export interface ApiEndpoint {
  name: string
  type: string
  url: string
}


// TMS

export interface TransportNode {
  id: number
  description: string
  name: string
}
export interface TransportRequest {
  ID: number
  Description: string
  Status: string
}

// transport request options with a node
export interface NodeTransportRequest {
  id: number
  description: string
  status: string
  origin: string
  createdAt: string
  createdBy: string
}

export interface TransportRoute {
  id: number
  description: string
  name: string
  sourceNodeId: number
  targetNodeId: number
}



// CPI
export interface Package {
  Id: string
  Name: string
  Description: string
  Version: string
  Mode: string
  ModifiedBy: string
  ModifiedAt: string
}

// design time artifact
export interface Artifact {
  TechID: string
  Version: string
  PackageID: string
  PackageName: string
  PackageVersion: string
  Name: string
  Type: string
  Description: string
  CreatedBy: string
  CreatedAt: string
  ModifiedBy: string
  ModifiedAt: string
}

export interface RuntimeArtifact {
  Id: string
  Version: string
  Name: string
  Type: string
  DeployedBy: string
  DeployedOn: string
}





export interface DeliveryRule {
  ID: number
  CreatedAt: string
  UpdatedAt: string
  DeletedAt?: string | null
  Name: string
  VersionPattern: string
  TopologyID?: number | null
  Topology?: { ID: number; Name: string } | null
  SkipApprove: boolean
  RequireJira: boolean
  Active: boolean
  CreatedBy: string
  UpdatedBy: string
}



// Artifact version history types
export interface ArtifactVersionHistoryItem {
  comment: string
  semanticVersion: string
  technicalVersion: number
  createdDate: string        // epoch milliseconds in string form
  createdBy: string
  state: string
}

export interface CpiTenantNodeData {
  NodeID: number, // equal to TransportNode.ID
  TenantID: number,
  TrToOp: Record<string, ArtifactTenantOperation>, // map[trNumber]ArtifactTenantOperation
  IsSource: boolean,
  Tenant: CpiTenant
}

export interface DeliverOpRequest {
  opIDs: number[]
  targetTenant: number // target tenant ID
  deliveryRequestID: number
}
export interface UserInfo {
  id: string
  userName: string
  email: string
  origin: string
  groups: {
    value: string
    display: string
    type: string
  }[]
}


export interface AppCount {
  Total: number
  StatusCounts: {[key: string]: number}
}


// --- Version Compare ---

export type SnapshotStatus = 'running' | 'completed' | 'failed' | 'none'
export type TriggerStatus = 'running' | 'rate_limited' | 'conflict'

export interface TriggerResult {
  status: TriggerStatus
}

export interface VersionCompareTenantInfo {
  id: number
  name: string
  isSource: boolean
  stage?: string
}

export interface VersionCompareArtifactTenantInfo {
  designTimeVersion?: string
  designTimeMatch?: boolean | null
  designTimeDraft?: boolean
  modifiedBy?: string
  modifiedAt?: string
  runtimeVersion?: string
  runtimeMatch?: boolean | null
  runtimeStatus?: string
  error?: string
}

export interface VersionCompareArtifact {
  id: string
  name: string
  type: string
  versions: Record<number, VersionCompareArtifactTenantInfo>
}

export interface VersionComparePackage {
  packageID: string
  artifacts: VersionCompareArtifact[]
}

export interface VersionCompareResponse {
  status: SnapshotStatus
  triggeredAt?: string
  completedAt?: string
  triggeredBy?: string
  error?: string
  tenants?: VersionCompareTenantInfo[]
  packages?: VersionComparePackage[]
}

export interface VersionCompareSummaryItem {
  deliveryRuleID: number
  deliveryRuleName: string
  sourceTenantName: string
  tenantCount: number
  status: SnapshotStatus
  triggeredAt?: string
  completedAt?: string
  matchedCount: number
  mismatchedCount: number
  totalArtifacts: number
}

export interface VersionCompareIncludedPackage {
  ID: number
  PackageID: string
  Description: string
  CreatedBy: string
}

// --- Auto-Create DR from Version Compare Mismatch ---

export interface ExistingDRInfo {
  id: number
  name: string
}

export interface PreviewDRArtifact {
  artifactID: string
  artifactName: string
  packageID: string
  type: string
  sourceVersion: string
  modifiedBy?: string
  modifiedAt?: string
  category: 'includable' | 'draft' | 'versionPattern' | 'duplicate'
  reason?: string
  existingDR?: ExistingDRInfo
}

export interface PreviewDRSummary {
  totalMismatch: number
  includable: number
  draft: number
  versionPattern: number
  duplicate: number
}

export interface PreviewDRResponse {
  snapshotID: number
  snapshotCompletedAt: string
  ruleName: string
  requireJira: boolean
  artifacts: PreviewDRArtifact[]
  summary: PreviewDRSummary
}

export interface ArtifactKey {
  artifactID: string
  packageID: string
  skipDeploy?: boolean
}

export interface CreateDRFromMismatchRequest {
  name: string
  jiraLink: string
  snapshotID: number
  snapshotCompletedAt: string
  artifactKeys: ArtifactKey[]
}

export interface MismatchSkipError {
  artifactID: string
  packageID: string
  reason: string
}

export interface CreateDRFromMismatchSummary {
  requested: number
  created: number
  errors: MismatchSkipError[]
}

export interface CreateDRFromMismatchResponse {
  deliveryRequest: DeliveryRequest
  summary: CreateDRFromMismatchSummary
}

export interface GenerateTRResult {
  transportRequestID: string
  transportRequestURL: string
}

export interface GenerateTRResponse {
  succeeded: { [opID: string]: GenerateTRResult }
  failed: { [opID: string]: string }
}

// --- System Configuration ---

export interface JiraConfig {
  ID?: number
  destinationName: string
  enabled: boolean
  endpoint?: string
}

export interface AnsStatus {
  bound: boolean
  endpoint?: string
}

export interface GitRepoConfig {
  ID?: number
  // Discriminator: 'pat' (default) or 'github_app'. Selects which fields the client authors.
  authMethod?: 'pat' | 'github_app'
  // Target selection (client-owned in BOTH modes).
  provider: string
  repo: string
  enabled: boolean
  // Connection identity (pat: client-owned · github_app: callback-owned, read-only to the client).
  destinationName: string
  owner: string
  // github_app credentials (callback-owned; github_app mode only; read-only to the client).
  githubAppId?: number
  githubInstallationId?: number
  githubAppSlug?: string
  // Computed by backend (github_app mode only): link to the App's settings page on GitHub.
  appSettingsUrl?: string
}

export interface GitOwnerInfo {
  login: string
  type: string // "User" | "Organization"
}

export interface GitRepoInfo {
  name: string
  fullName: string
  private: boolean
}

export interface ConnectivityStatus {
  name: string
  type: string    // "database" | "tms" | "cpi_tenant" | "integration"
  status: string  // "ok" | "error" | "disabled"
  message?: string
}

export interface ConnectivityReport {
  checkedAt: string
  results: ConnectivityStatus[]
}

export interface BackfillOpDetail {
  opID: number
  tenantID: number
  name: string
  version: string
  oldTechID: string
  newTechID?: string
  status: 'fixed' | 'skipped' | 'failed'
  error?: string
}

export interface BackfillTechIDResult {
  total: number
  fixed: number
  skipped: number
  failed: number
  dryRun: boolean
  details: BackfillOpDetail[]
}

// --- Operations History ---

export interface OperationsHistoryItem {
  id: number
  artifactTechID: string
  artifactName: string
  artifactVersion: string
  artifactType: string
  packageID: string
  tenantID: number
  tenantName: string
  deliveryRequestID: number
  deliveryRequestName: string
  deliveryRuleName: string
  transportRequestNumber: string
  requestState: string
  importState: string
  deployState: string
  skipDeploy: boolean
  lastError: string
  createdBy: string
  updatedBy: string
  createdAt: string
  updatedAt: string
}

export interface OperationsHistoryResponse {
  data: OperationsHistoryItem[]
  total: number
  page: number
  pageSize: number
}

export interface HistoryFilterOption {
  id: number
  name: string
}

export interface OperationsHistoryFilters {
  tenants: HistoryFilterOption[]
  artifactTypes: string[]
  deliveryRules: HistoryFilterOption[]
  operators: string[]
}

export interface OperationCondition {
  ID: number
  CreatedAt: string
  DeliveryRequestID: number
  ArtifactTenantOperationID: number
  State: 'Error' | 'Warn' | 'Success'
  Message: string
}
// --- RFC 032 P1: delivery topology ---

export type TransportMode = 'TMS' | 'DIRECT'
export type Threshold = 'ALL' | 'AT_LEAST_N' | 'ANY'

export interface TopologyIssue {
  code: string
  path?: string
  stage?: string
  tenants?: string[]
  message: string
}

export interface TopologyDocStage {
  name: string
  upstream?: string
  members: { tenants?: string[]; selector?: Record<string, string>; exclude?: string[] }
  entry?: { requireApproval: boolean }
  exit?: { threshold: Threshold; n?: number }
}

export interface TopologyDocument {
  schemaVersion: number
  kind: string
  name: string
  description?: string
  transportMode: TransportMode
  stages: TopologyDocStage[]
}

export interface ResolvedMember {
  tenantId: number
  tenant: string
}

export interface ResolvedStage {
  name: string
  role: 'SOURCE' | 'STAGE'
  upstream?: string
  entry?: { requireApproval: boolean }
  exit?: { threshold: Threshold; n?: number }
  members: ResolvedMember[]
}

export interface TopologyExclusion {
  stage: string
  tenantId?: number
  tenant: string
  cause: 'SPEC_EXCLUDE' | 'NOT_READY' | 'UNREACHABLE' | 'NOT_FOUND'
  detail?: string
}

export interface ResolvedTopology {
  version: number
  origin: { topologyId: number; topologyName: string; revision: number; generatedAt: string }
  transportMode: TransportMode
  stages: ResolvedStage[]
  report: { excluded?: TopologyExclusion[]; warnings?: TopologyIssue[] }
}

// Mirrors pkg/topology ChangeKind.
export type TopologyChangeKind =
  | 'TRANSPORT_MODE_CHANGED'
  | 'SOURCE_TENANT_CHANGED'
  | 'STAGE_ADDED'
  | 'STAGE_REMOVED'
  | 'UPSTREAM_CHANGED'
  | 'ENTRY_CHANGED'
  | 'EXIT_CHANGED'
  | 'MEMBERS_ADDED'
  | 'MEMBERS_REMOVED'

export interface TopologyChange {
  kind: TopologyChangeKind
  stage?: string
  from?: string
  to?: string
  tenants?: string[]
}

export interface TopologyPreview {
  topologyId?: number
  name: string
  /** Target version: predicted in dry-run, stored after successful apply. */
  revision?: number
  changed: boolean
  referencedRuleCount?: number
  violations: TopologyIssue[]
  warnings: TopologyIssue[]
  resolvedTopology: ResolvedTopology | null
  rejections: TopologyIssue[]
  changes: TopologyChange[]
}

export interface TopologySummary {
  id: number
  name: string
  currentRevision: number
  document: TopologyDocument
  referencedByRules?: string[]
  updatedBy: string
  updatedAt: string
}

export interface TopologyDetail extends TopologySummary {
  resolvedTopology: ResolvedTopology | null
  violations: TopologyIssue[]
  rejections: TopologyIssue[]
}

export interface TopologyRevisionInfo {
  revision: number
  createdBy: string
  createdAt: string
}

export interface LabelUsage {
  key: string
  values: { value: string; count: number }[]
}

export interface LabelMembershipChange {
  kind: 'JOIN' | 'LEAVE' | 'MOVE'
  topologyId: number
  topology: string
  fromStage?: string
  toStage?: string
}

export interface LabelExecutionChange {
  topologyId: number
  topology: string
  kind: 'MEMBERS_ADDED' | 'MEMBERS_REMOVED'
  stage: string
  tenants: string[]
  excluded?: TopologyExclusion[]
}

export interface LabelPlanResult {
  labels: Record<string, string>
  changes: LabelMembershipChange[]
  executionChanges: LabelExecutionChange[]
  violations: TopologyIssue[]
  warnings: TopologyIssue[]
  requiresConfirm: boolean
}

export interface TenantTopologyMembership {
  topologyId: number
  topology: string
  transportMode: TransportMode
  stage: string
  status: 'MEMBER' | 'NOT_READY' | 'UNREACHABLE'
  detail?: string
}

export interface DrDriftChange extends TopologyChange {
  excluded?: TopologyExclusion[]
}

export type DriftUnavailable = 'TOPOLOGY_DELETED' | 'TMS_UNREADABLE'

export interface DrDriftReport {
  computed: boolean
  topologyId?: number
  topologyName?: string
  snapRevision?: number
  nowRevision?: number
  generatedAt?: string
  changes: DrDriftChange[]
  unavailable?: DriftUnavailable | ''
  ruleTopologyNote?: string
}

export type TmsRouteKind = 'SUPPORT' | 'W1' | 'W2' | 'OTHER'

export interface TmsViewNode {
  nodeId: number
  nodeName: string
  tenants: string[]
  stage?: string
  inTopology: boolean
  ready: boolean
}

export interface TmsViewRoute {
  sourceNodeId: number
  sourceNodeName: string
  targetNodeId: number
  targetNodeName: string
  kind: TmsRouteKind
  fromStage?: string
  toStage?: string
}

export interface TmsViewMissingRoute {
  fromStage: string
  toStage: string
  targetTenant: string
  targetNodeId: number
  targetNodeName: string
  upstreamTenants: string[]
  upstreamNodeIds: number[]
  detail: string
}

export interface TmsView {
  available: boolean
  unavailableReason?: string
  unavailableDetail?: string
  nodes: TmsViewNode[]
  routes: TmsViewRoute[]
  missingRoutes: TmsViewMissingRoute[]
  warnings: TopologyIssue[]
}
