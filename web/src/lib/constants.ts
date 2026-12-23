import type { DocStatus, EventAction } from './types'

export const DOCUMENT_TYPES = [
  'ADMIN RELATED',
  'DIVISION ADVISORY',
  'COMMUNICATION/REQUEST',
  'CERTIFICATE',
  'DIVISION MEMO',
  'ASSIGNMENT ORDER',
  'FIDELITY BOND',
  'FORM 6',
  'INDORSEMENT',
  'ITINERARY OF TRAVEL',
  'L&D',
  'LEGAL MATTERS',
  'MOA',
  'NOSA',
  'NOSI',
  'OFFICE MEMO',
  'OTHERS',
  'PAYROLL RELATED',
  'POW',
  'PPMP / APP',
  'PROCUREMENT OF GOODS',
  'PROPOSAL',
  'PROVIDENT LOAN/FUND',
  'RCA',
  'REALIGNMENT',
  'REGIONAL ADVISORY',
  'REGIONAL MEMO',
  'REINSTATEMENT',
  'RETIREMENT / SEPARATION',
  'SPECIAL ORDER / COC',
  'TRAVEL ORDER [ABROAD]',
  'TRAVEL ORDER [LOCAL]',
  'TRIP TICKET',
]

export const INSTRUCTIONS = [
  'For Initial',
  'For Filing',
  'For Compliance',
  'For Comment/Recommendation',
  'For Appropriate Action',
  'For your information',
  'For your participation',
  'For information dissemination',
  'For note & return',
  'For investigation/verification/validation',
  'Please come for conference',
  'Please give preferential attention',
  'Please prepare reply/indorsement',
  'Urgent/Expedite Action',
]

// A document is routed with the outcome/action it needs. These same five
// choices apply to every division office. OSDS additionally gets the
// "With instruction" option, which opens the ACTION SLIP.
export const ROUTE_STATUS_OPTIONS = [
  { value: 'FOR_APPROPRIATE_ACTION', label: 'For appropriate action' },
  { value: 'FOR_SIGNATURE_APPROVAL', label: 'For signature / approval' },
  { value: 'SIGNED', label: 'Signed' },
  { value: 'UNSIGNED', label: 'Unsigned' },
  { value: 'UNSIGNED_FOR_PROCESSING', label: 'Unsigned for processing' },
  { value: 'FOR_REVISION', label: 'For revision' },
] as const

export const OSDS_ROUTE_STATUS_OPTIONS = [
  { value: 'WITH_INSTRUCTION', label: 'With instruction' },
  ...ROUTE_STATUS_OPTIONS,
] as const

export const RETURN_STATUS_OPTIONS = ROUTE_STATUS_OPTIONS

export const WITH_INSTRUCTION = 'WITH_INSTRUCTION'

/** Supporting / financial instruments attached along a document's route. */
export const COMPANION_DOC_KINDS = [
  { value: 'OBR', label: 'OBR (Obligation Request & Status)' },
  { value: 'VOUCHER', label: 'Voucher / Disbursement Voucher' },
  { value: 'IRS', label: 'IRS' },
  { value: 'PROCUREMENT_DOCS', label: 'Procurement documents' },
  { value: 'PAYROLL', label: 'Payroll' },
  { value: 'OTHER', label: 'Other…' },
] as const

export type CompanionDocKind = (typeof COMPANION_DOC_KINDS)[number]['value']

export function companionDocLabel(kind: string, customLabel?: string | null): string {
  if (kind === 'OTHER') return customLabel || 'Other'
  return COMPANION_DOC_KINDS.find((item) => item.value === kind)?.label ?? kind.replace(/_/g, ' ')
}

/** Smart default suggestion when an office records a companion document. */
export const COMPANION_DOC_SUGGESTIONS: Record<string, CompanionDocKind[]> = {
  BUDGET: ['OBR'],
  ACCOUNTING: ['VOUCHER', 'PAYROLL'],
  CASH: ['VOUCHER'],
  PAYROLL: ['PAYROLL'],
  SUPPLY: ['IRS'],
  PROCUREMENT: ['PROCUREMENT_DOCS'],
  AOV: ['PROCUREMENT_DOCS', 'IRS'],
}

export function suggestedCompanionKind(officeCode?: string | null): CompanionDocKind {
  return COMPANION_DOC_SUGGESTIONS[officeCode ?? '']?.[0] ?? 'OBR'
}

export type CompanionDocDraft = {
  kind: CompanionDocKind
  customLabel: string
  referenceNo: string
  amount: string
  docDate: string
  notes: string
}

export type ActionSlipDestination = {
  /** Label printed on the ACTION SLIP. */
  label: string
  /** Office code that actually receives the copy. */
  officeCode: string
}

export type ActionSlipGroup = {
  label: string
  /** Optional selectable head of the group (e.g. route only to the CID Chief). */
  head?: ActionSlipDestination
  options: ActionSlipDestination[]
}

// ACTION SLIP destinations, grouped the way the paper slip lists them.
// The group head (AOV, CID Chief, SGOD Chief) can be selected on its own when
// a document is routed only to the head; otherwise its sub-units are. SCHOOL
// HEAD is a single label that routes to RECORDS (the releasing section).
export const ACTION_SLIP_GROUPS: ActionSlipGroup[] = [
  {
    label: 'Office of the Schools Division Superintendent',
    options: [
      { label: 'ASDS', officeCode: 'ASDS' },
      { label: 'LEGAL', officeCode: 'LEGAL' },
      { label: 'ICT', officeCode: 'ICT' },
      { label: 'ACCOUNTING', officeCode: 'ACCOUNTING' },
      { label: 'BUDGET', officeCode: 'BUDGET' },
    ],
  },
  {
    label: 'Admin & General Services (AOV)',
    head: { label: 'ADMIN & GEN SERVICES (AOV)', officeCode: 'AOV' },
    options: [
      { label: 'HR', officeCode: 'PERSONNEL' },
      { label: 'PROPERTY & SUPPLY', officeCode: 'SUPPLY' },
      { label: 'RECORDS', officeCode: 'RECORDS' },
      { label: 'CASH', officeCode: 'CASH' },
      { label: 'PROCUREMENT', officeCode: 'PROCUREMENT' },
    ],
  },
  {
    label: 'CID Chief',
    head: { label: 'CID CHIEF', officeCode: 'CID' },
    options: [
      { label: 'EPS', officeCode: 'CID-EPS' },
      { label: 'LRMDS', officeCode: 'LRMDS' },
      { label: 'ALS', officeCode: 'ALS' },
      { label: 'PSDS', officeCode: 'PSDS' },
    ],
  },
  {
    label: 'SGOD Chief',
    head: { label: 'SGOD CHIEF', officeCode: 'SGOD' },
    options: [
      { label: 'EPS', officeCode: 'SGOD-EPS' },
      { label: 'PLANNING & RESEARCH', officeCode: 'PLANNING' },
      { label: 'M&E', officeCode: 'ME' },
      { label: 'HRD', officeCode: 'HRD' },
      { label: 'SOCIAL MOBILIZATION', officeCode: 'SOC_MOB' },
      { label: 'EDUCATIONAL FACILITIES', officeCode: 'EDUC_FAC' },
      { label: 'DRRM', officeCode: 'DRRM' },
      { label: 'SCHOOL HEALTH AND NUTRITION', officeCode: 'SCHOOL_HEALTH' },
      { label: 'YOUTH FORMATION', officeCode: 'YOUTH' },
      { label: 'LEARNER WELLNESS OFFICER', officeCode: 'LEARNER_WELLNESS' },
    ],
  },
  {
    label: 'School Head',
    options: [{ label: 'SCHOOL HEAD', officeCode: 'RECORDS' }],
  },
]

export const STATUS_LABELS: Record<DocStatus, string> = {
  IN_TRANSIT: 'In transit',
  RECEIVED: 'Received',
  ON_HAND: 'On hand',
  SIGNED: 'Signed',
  UNSIGNED: 'Unsigned',
  FOR_REVISION: 'For revision',
  UNSIGNED_FOR_PROCESSING: 'Unsigned for processing',
  FOR_SIGNATURE_APPROVAL: 'For signature / approval',
  FOR_APPROPRIATE_ACTION: 'For appropriate action',
  WITH_INSTRUCTION: 'With instruction',
  DISSEMINATED: 'For dissemination',
  COMPLETED: 'Completed',
  ARCHIVED: 'Archived',
}

export const STATUS_STYLES: Record<DocStatus, string> = {
  IN_TRANSIT: 'bg-sky-100 text-sky-800',
  RECEIVED: 'bg-indigo-100 text-indigo-800',
  ON_HAND: 'bg-slate-100 text-slate-700',
  SIGNED: 'bg-emerald-100 text-emerald-800',
  UNSIGNED: 'bg-rose-100 text-rose-800',
  FOR_REVISION: 'bg-amber-100 text-amber-800',
  UNSIGNED_FOR_PROCESSING: 'bg-orange-100 text-orange-800',
  FOR_SIGNATURE_APPROVAL: 'bg-cyan-100 text-cyan-800',
  FOR_APPROPRIATE_ACTION: 'bg-blue-100 text-blue-800',
  WITH_INSTRUCTION: 'bg-purple-100 text-purple-800',
  DISSEMINATED: 'bg-violet-100 text-violet-800',
  COMPLETED: 'bg-teal-100 text-teal-800',
  ARCHIVED: 'bg-slate-200 text-slate-700',
}

export const ACTION_LABELS: Record<EventAction, string> = {
  CREATED: 'Document recorded',
  ROUTED: 'Routed',
  RECEIVED: 'Received',
  STATUS_CHANGED: 'Status changed',
  COMPLETED: 'Completed',
  ARCHIVED: 'Archived',
  NOTE: 'Note',
}

export const DOCUMENT_TABS = [
  { value: 'incoming', label: 'Incoming documents' },
  { value: 'current', label: 'Current documents' },
  { value: 'routed', label: 'Routed' },
  { value: 'completed', label: 'Completed / Archived' },
] as const

export type DocumentTab = (typeof DOCUMENT_TABS)[number]['value']
