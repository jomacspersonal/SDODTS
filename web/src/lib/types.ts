export type OfficeKind = 'DIVISION_OFFICE' | 'SCHOOL'

export type Office = {
  id: number
  code: string
  name: string
  kind: OfficeKind
  color: string
  parentId: number | null
  active?: boolean
  routable?: boolean
}

export type SessionUser = {
  id: number
  username: string
  fullName: string
  role: string
  officeId: number | null
  officeCode?: string | null
  mustChangePassword?: boolean
}

export type DocumentTypeItem = { id: number; name: string; active?: boolean; sortOrder?: number; slaDays?: number | null }
export type ManagedUser = {
  id: number
  username: string
  fullName: string
  role: string
  officeId: number | null
  active: boolean
  mustChangePassword?: boolean
  office: Office | null
}

export type DocStatus =
  | 'IN_TRANSIT'
  | 'RECEIVED'
  | 'ON_HAND'
  | 'SIGNED'
  | 'UNSIGNED'
  | 'FOR_REVISION'
  | 'UNSIGNED_FOR_PROCESSING'
  | 'FOR_SIGNATURE_APPROVAL'
  | 'FOR_APPROPRIATE_ACTION'
  | 'WITH_INSTRUCTION'
  | 'DISSEMINATED'
  | 'COMPLETED'
  | 'ARCHIVED'

export type EventAction =
  | 'CREATED'
  | 'ROUTED'
  | 'RECEIVED'
  | 'STATUS_CHANGED'
  | 'COMPLETED'
  | 'ARCHIVED'
  | 'NOTE'

export type UserRef = {
  id: number
  fullName: string
}

export type DocumentDestination = {
  documentId: number
  office: Office | null
  status: DocStatus
  pendingReceipt: boolean
}

export type SlaInfo = {
  slaDays: number | null
  dueAt: string | null
  status: 'NO_SLA' | 'ON_TIME' | 'DUE_SOON' | 'OVERDUE' | 'COMPLETED_ON_TIME' | 'COMPLETED_LATE'
  daysLeft: number | null
}

export type AuditLogItem = {
  id: number
  createdAt: string
  actorUserId: number | null
  actorUsername: string | null
  actorRole: string | null
  actorOfficeId: number | null
  action: string
  entityType: string
  entityId: number | null
  documentId: number | null
  trackingNo: string | null
  details: unknown
  ipAddress: string | null
}

export type DocumentListItem = {
  id: number
  trackingNo: string
  docType: string | null
  subject: string
  content: string | null
  docDate: string
  value: string | null
  status: DocStatus
  currentOfficeId: number | null
  currentOffice: Office | null
  pendingReceipt: boolean
  createdById: number
  createdBy: UserRef
  _count: { events: number }
  completedAt: string | null
  archivedAt: string | null
  createdAt: string
  updatedAt: string
  arrivedAt?: string
  sla?: SlaInfo
  /** Present on Routed tab rows: every destination sharing the tracking number. */
  destinations?: DocumentDestination[]
}

export type CompanionDoc = {
  id: number
  documentId: number
  eventId: number | null
  kind: string
  customLabel: string | null
  referenceNo: string | null
  amount: string | null
  docDate: string | null
  notes: string | null
  createdById: number
  createdBy: UserRef
  createdAt: string
}

export type DocumentEvent = {
  id: number
  documentId: number
  action: EventAction
  status: DocStatus | null
  instructions: string[] | null
  /** Sub-units endorsed for internal attention (not separate DTS destinations). */
  attentionTo?: string[] | null
  remarks: string | null
  createdAt: string
  fromOffice: Office | null
  toOffice: Office | null
  /** Present for multi-destination routes (ACTION SLIP) so history shows all offices. */
  toOffices?: Office[]
  actedBy: UserRef
}

export type RelatedCopy = { id: number; status: DocStatus; pendingReceipt: boolean; currentOffice: Office | null }
export type DocumentDetail = DocumentListItem & {
  events: DocumentEvent[]
  relatedCopies?: RelatedCopy[]
  companionDocs?: CompanionDoc[]
}

export type DashboardSummary = {
  incoming: number
  current: number
  routed: number
  completed: number
  total: number
  perOffice: Array<{ office: Office; count: number }>
}

export type OverdueDocument = DocumentListItem & {
  arrivedAt: string
  hoursAtOffice: number
  level: 'warning' | 'overdue'
}

export type OverdueResponse = {
  items: OverdueDocument[]
  counts: { warning: number; overdue: number; incoming: number; total: number }
}

export type TypeCount = { type: string; count: number }

export type OfficeTotals = {
  received: number
  routed: number
  completed: number
  archived: number
  onHand: number
  awaiting: number
  /** Document-type breakdown behind the received/routed totals. */
  receivedByType: TypeCount[]
  routedByType: TypeCount[]
}

export type OfficeSummary = Office & OfficeTotals

export type OfficeSummaryResponse = {
  offices: OfficeSummary[]
  totals: OfficeTotals
}

export type ReportDocument = DocumentListItem & {
  events?: DocumentEvent[]
}

export type ReportDocumentsResponse = {
  office: Office
  items: ReportDocument[]
  total: number
  page: number
  pageSize: number
}

export type MonthlyRow = {
  key: string
  label: string
  detail: string | null
  months: number[]
  total: number
}

export type MonthlyMatrix = {
  rows: MonthlyRow[]
  totals: number[]
  grandTotal: number
}

export type MonthlyReport = {
  year: number
  years: number[]
  seesAll: boolean
  officeId: number | null
  received: MonthlyMatrix
  routedPerOffice: MonthlyMatrix
  routedStatus: MonthlyMatrix
}

export type Paginated<T> = {
  items: T[]
  total: number
  page: number
  pageSize: number
}
