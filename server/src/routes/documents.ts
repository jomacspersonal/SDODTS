import { Router } from 'express'
import { Prisma, type DocStatus } from '@prisma/client'
import { prisma } from '../db.js'
import { writeAuditLog } from '../audit.js'
import { computeSla } from '../sla.js'
import { requireAuth } from '../auth.js'
import { documentScope, getViewer, type Viewer } from '../scope.js'
import { nextTrackingNo } from '../tracking.js'

export const documentsRouter = Router()
documentsRouter.use(requireAuth)

const officeSelect = { id: true, code: true, name: true, kind: true, color: true }
const userSelect = { id: true, fullName: true }

const listInclude = {
  currentOffice: { select: officeSelect },
  createdBy: { select: userSelect },
  _count: { select: { events: { where: { action: 'ROUTED' as const } } } },
}

const companionDocInclude = {
  orderBy: { createdAt: 'asc' as const },
  include: { createdBy: { select: userSelect } },
}

const detailInclude = {
  ...listInclude,
  events: {
    orderBy: { createdAt: 'asc' as const },
    include: {
      fromOffice: { select: officeSelect },
      toOffice: { select: officeSelect },
      actedBy: { select: userSelect },
    },
  },
  companionDocs: companionDocInclude,
}

const COMPANION_DOC_KINDS = ['OBR', 'VOUCHER', 'IRS', 'PROCUREMENT_DOCS', 'PAYROLL', 'OTHER'] as const

// Every division office routes a document with one of these outcomes.
const ROUTE_STATUSES: DocStatus[] = [
  'FOR_APPROPRIATE_ACTION',
  'FOR_SIGNATURE_APPROVAL',
  'SIGNED',
  'UNSIGNED',
  'UNSIGNED_FOR_PROCESSING',
  'FOR_REVISION',
]

const ACTIVE_STATUSES: DocStatus[] = [
  'IN_TRANSIT',
  'RECEIVED',
  'ON_HAND',
  'SIGNED',
  'UNSIGNED',
  'FOR_REVISION',
  'UNSIGNED_FOR_PROCESSING',
  'FOR_SIGNATURE_APPROVAL',
  'FOR_APPROPRIATE_ACTION',
  'WITH_INSTRUCTION',
  'DISSEMINATED',
]

function parseId(raw: string): number | null {
  const id = Number(raw)
  return Number.isInteger(id) && id > 0 ? id : null
}

/**
 * Base number shared by every copy of a multi-destination route, e.g.
 * OSDS-2026-000042. Older copies may still have a -2/-3 suffix, so strip it
 * when the number otherwise looks like the standard format.
 */
function baseTrackingNo(trackingNo: string): string {
  const match = trackingNo.match(/^(OSDS-\d{4}-\d{6})-\d+$/)
  return match ? match[1] : trackingNo
}

function readInstructions(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.map((item) => String(item)).filter(Boolean) : []
}

type CompanionDocInput = {
  kind: string
  customLabel: string | null
  referenceNo: string | null
  amount: Prisma.Decimal | null
  docDate: Date | null
  notes: string | null
}

function readCompanionDocs(raw: unknown): CompanionDocInput[] | null {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw)) return null
  const items = raw.slice(0, 20)
  const out: CompanionDocInput[] = []
  for (const entry of items) {
    if (!entry || typeof entry !== 'object') return null
    const row = entry as Record<string, unknown>
    const kind = String(row.kind ?? '').trim().toUpperCase()
    if (!COMPANION_DOC_KINDS.includes(kind as (typeof COMPANION_DOC_KINDS)[number])) return null
    const customLabel = row.customLabel ? String(row.customLabel).trim().slice(0, 120) : null
    if (kind === 'OTHER' && !customLabel) return null
    const referenceNo = row.referenceNo ? String(row.referenceNo).trim().slice(0, 80) : null
    const notes = row.notes ? String(row.notes).trim().slice(0, 1000) : null
    const parsedAmount = parseValue(row.amount)
    if (!parsedAmount.ok) return null
    let docDate: Date | null = null
    if (row.docDate) {
      docDate = new Date(String(row.docDate))
      if (Number.isNaN(docDate.getTime())) return null
    }
    out.push({
      kind,
      customLabel: kind === 'OTHER' ? customLabel : null,
      referenceNo,
      amount: parsedAmount.value,
      docDate,
      notes,
    })
  }
  return out
}

function companionDocData(input: CompanionDocInput, documentId: number, eventId: number | null, createdById: number) {
  return { ...input, documentId, eventId, createdById }
}

type WithOffice = { id: number; currentOfficeId: number | null; createdAt: Date }

async function attachArrivedAt<T extends WithOffice & { docType?: string | null; docDate: Date; createdAt: Date; completedAt?: Date | null; archivedAt?: Date | null; status: any }>(items: T[]): Promise<Array<T & { arrivedAt: string; sla: ReturnType<typeof computeSla> }>> {
  if (items.length === 0) return [] as Array<T & { arrivedAt: string; sla: ReturnType<typeof computeSla> }>
  const ids = items.map((item) => item.id)
  const docTypes = [...new Set(items.map((i) => i.docType).filter((v): v is string => Boolean(v)))]
  const [events, slaRows, holidays] = await Promise.all([
    prisma.documentEvent.findMany({
      where: { documentId: { in: ids }, action: { in: ['ROUTED', 'CREATED'] } },
      orderBy: { createdAt: 'desc' },
      select: { documentId: true, toOfficeId: true, createdAt: true },
    }),
    docTypes.length ? prisma.documentType.findMany({ where: { name: { in: docTypes } }, select: { name: true, slaDays: true } }) : Promise.resolve([]),
    (prisma as any).holiday.findMany({ select: { date: true } }).catch(() => []),
  ])
  const holidaySet = new Set((holidays as Array<{ date: Date }>).map((h) => {
    const d = new Date(h.date); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
  }))
  const slaMap = new Map(slaRows.map((r) => [r.name, r.slaDays]))
  return items.map((item) => {
    // SLA starts when the document is routed/arrived at the current office.
    // Prefer ROUTED event; fall back to CREATED event at that office, then createdAt.
    const match = events.find((event) => event.documentId === item.id && event.toOfficeId === item.currentOfficeId)
    const arrivedAt = (match?.createdAt ?? item.createdAt).toISOString()
    const sla = computeSla({
      docDate: arrivedAt,
      createdAt: item.createdAt,
      completedAt: item.completedAt ?? null,
      archivedAt: item.archivedAt ?? null,
      status: item.status,
      slaDays: item.docType ? slaMap.get(item.docType) ?? null : null,
      holidays: holidaySet,
    })
    return { ...item, arrivedAt, sla }
  })
}

/**
 * Where clause for the four document tabs. Tabs are relative to the logged-in
 * office/school; admins/OSDS still read everything through the scope, but the
 * tab itself follows their own unit.
 */
function tabWhere(tab: string, viewer: Viewer): Prisma.DocumentWhereInput {
  const scope = documentScope(viewer)
  const officeId = viewer.officeId

  if (tab === 'completed') {
    return { AND: [scope, { status: { in: ['COMPLETED', 'ARCHIVED'] } }] }
  }

  if (!officeId) return { id: -1 }

  if (tab === 'incoming') {
    return {
      AND: [
        scope,
        { status: { in: ACTIVE_STATUSES } },
        { pendingReceipt: true, currentOfficeId: officeId },
      ],
    }
  }

  if (tab === 'routed') {
    return {
      AND: [
        scope,
        { status: { in: ACTIVE_STATUSES } },
        { currentOfficeId: { not: officeId } },
        { events: { some: { action: 'ROUTED', fromOfficeId: officeId } } },
      ],
    }
  }

  // 'current' (default): received and still with this office/school.
  return {
    AND: [
      scope,
      { status: { in: ACTIVE_STATUSES } },
      { pendingReceipt: false, currentOfficeId: officeId },
    ],
  }
}

function parseValue(raw: unknown): { ok: true; value: Prisma.Decimal | null } | { ok: false } {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { ok: true, value: null }
  }
  const n = Number(raw)
  if (!Number.isFinite(n)) return { ok: false }
  return { ok: true, value: new Prisma.Decimal(n) }
}

documentsRouter.get('/', async (req, res) => {
  const tab = String(req.query.tab ?? 'current')
  const q = String(req.query.q ?? '').trim()
  const page = Math.max(1, Number(req.query.page ?? 1) || 1)
  const pageSize = Math.min(100, Math.max(10, Number(req.query.pageSize ?? 25) || 25))
  const sort = String(req.query.sort ?? '').trim()
  const statusFilter = String(req.query.status ?? '').trim().toUpperCase()
  const docTypeFilter = String(req.query.docType ?? '').trim()
  const overdueOnly = String(req.query.overdue ?? '') === '1'

  const viewer = await getViewer(req.user!)
  const where: Prisma.DocumentWhereInput = tabWhere(tab, viewer)

  if (q) {
    where.OR = [
      { trackingNo: { contains: q } },
      { subject: { contains: q } },
      { content: { contains: q } },
      { docType: { contains: q } },
    ]
  }

  if (statusFilter && (tab === 'current' || tab === 'incoming' || tab === 'completed')) {
    const allowed = new Set<string>([...ACTIVE_STATUSES, 'COMPLETED', 'ARCHIVED'])
    if (allowed.has(statusFilter)) {
      // Narrow within the tab's existing status constraints.
      const andClauses = Array.isArray((where as { AND?: unknown[] }).AND) ? ((where as { AND: Prisma.DocumentWhereInput[] }).AND) : []
      andClauses.push({ status: statusFilter as DocStatus })
      ;(where as { AND: Prisma.DocumentWhereInput[] }).AND = andClauses
    }
  }

  if (docTypeFilter && (tab === 'current' || tab === 'incoming' || tab === 'completed')) {
    const andClauses = Array.isArray((where as { AND?: unknown[] }).AND) ? ((where as { AND: Prisma.DocumentWhereInput[] }).AND) : []
    andClauses.push({ docType: docTypeFilter })
    ;(where as { AND: Prisma.DocumentWhereInput[] }).AND = andClauses
  }

    if (tab === 'routed') {
    // One routed document may have several destination copies. Group them by
    // tracking number so the Routed tab shows a single line with every
    // destination and one shared tracking number.
    const all = await prisma.document.findMany({
      where,
      include: listInclude,
      orderBy: [{ docDate: 'desc' }, { id: 'desc' }],
    })

    const groups = new Map<string, typeof all>()
    for (const item of all) {
      const key = baseTrackingNo(item.trackingNo)
      const group = groups.get(key)
      if (group) group.push(item)
      else groups.set(key, [item])
    }

    const grouped = [...groups.entries()].map(([trackingNo, copies]) => {
      const ordered = [...copies].sort((a, b) => a.id - b.id)
      const representative = ordered[0]
      return {
        ...representative,
        trackingNo,
        destinations: ordered.map((copy) => ({
          documentId: copy.id,
          office: copy.currentOffice,
          status: copy.status,
          pendingReceipt: copy.pendingReceipt,
        })),
      }
    })

    const pageItems = grouped.slice((page - 1) * pageSize, page * pageSize)
    res.json({
      items: await attachArrivedAt(pageItems),
      total: grouped.length,
      page,
      pageSize,
    })
    return
  }

  if (tab === 'incoming' || tab === 'current') {
    const all = await prisma.document.findMany({
      where,
      include: listInclude,
      orderBy: [{ docDate: 'desc' }, { id: 'desc' }],
    })
    let withAge = await attachArrivedAt(all)
    const now = Date.now()

    if (overdueOnly) {
      withAge = withAge.filter((doc) => (now - new Date(doc.arrivedAt).getTime()) / 36e5 >= 24)
    }

    const sorted = withAge.sort((a, b) => {
      const ha = (now - new Date(a.arrivedAt).getTime()) / 36e5
      const hb = (now - new Date(b.arrivedAt).getTime()) / 36e5
      const la = ha >= 72 ? 2 : ha >= 24 ? 1 : 0
      const lb = hb >= 72 ? 2 : hb >= 24 ? 1 : 0

      switch (sort) {
        case 'longest':
          return hb - ha || +new Date(b.docDate) - +new Date(a.docDate)
        case 'newest':
          return ha - hb || +new Date(b.docDate) - +new Date(a.docDate)
        case 'docDateAsc':
          return +new Date(a.docDate) - +new Date(b.docDate) || a.id - b.id
        case 'docDateDesc':
          return +new Date(b.docDate) - +new Date(a.docDate) || b.id - a.id
        case 'docTypeAsc':
          return (a.docType ?? '').localeCompare(b.docType ?? '') || +new Date(b.docDate) - +new Date(a.docDate) || b.id - a.id
        case 'docTypeDesc':
          return (b.docType ?? '').localeCompare(a.docType ?? '') || +new Date(b.docDate) - +new Date(a.docDate) || b.id - a.id
        case 'overdue':
        default:
          if (lb !== la) return lb - la
          if (la > 0 && hb !== ha) return hb - ha
          return +new Date(b.docDate) - +new Date(a.docDate) || b.id - a.id
      }
    })

    res.json({
      items: sorted.slice((page - 1) * pageSize, page * pageSize),
      total: sorted.length,
      page,
      pageSize,
    })
    return
  }

  const [total, items] = await prisma.$transaction([
    prisma.document.count({ where }),
    prisma.document.findMany({
      where,
      include: listInclude,
      orderBy: [{ docDate: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ])

  res.json({ items: await attachArrivedAt(items), total, page, pageSize })
})

documentsRouter.post('/', async (req, res) => {
  const user = req.user!
  const subject = String(req.body?.subject ?? '').trim()
  if (!subject) {
    res.status(400).json({ error: 'Subject is required' })
    return
  }

  const docType = req.body?.docType ? String(req.body.docType).trim() : null
  const content = req.body?.content ? String(req.body.content).trim() || null : null

  // The document date is always today; the current office is always the
  // logged-in user's office. Both are set server-side so they can't be spoofed.
  const docDate = new Date()

  const parsedValue = parseValue(req.body?.value)
  if (!parsedValue.ok) {
    res.status(400).json({ error: 'Invalid value' })
    return
  }

  const officeId: number | null = user.officeId

  const created = await prisma.$transaction(async (tx) => {
    const trackingNo = await nextTrackingNo(tx, docDate)
    const doc = await tx.document.create({
      data: {
        trackingNo,
        docType,
        subject,
        content,
        docDate,
        value: parsedValue.value,
        status: 'ON_HAND',
        currentOfficeId: officeId,
        createdById: user.id,
      },
    })

    await tx.documentEvent.create({
      data: {
        documentId: doc.id,
        toOfficeId: officeId ?? null,
        action: 'CREATED',
        status: 'ON_HAND',
        remarks: 'Document recorded',
        actedById: user.id,
      },
    })

    return doc
  })

  await writeAuditLog(prisma, req, { action: 'DOCUMENT_CREATED', entityType: 'document', entityId: created.id, documentId: created.id, trackingNo: created.trackingNo, details: { subject: created.subject, docType: created.docType, status: created.status, officeId } })
  res.status(201).json({ document: created })
})

documentsRouter.get('/:id', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid document id' })
    return
  }

  const document = await prisma.document.findFirst({
    where: { AND: [{ id }, documentScope(await getViewer(req.user!))] },
    include: detailInclude,
  })
  if (!document) {
    res.status(404).json({ error: 'Document not found' })
    return
  }

  // For multi-destination routes (ACTION SLIP), sibling document copies share
  // the same tracking number but each has only its own ROUTED event. Merge
  // destination offices from matching sibling ROUTED events so history shows all.
  const siblings = await prisma.document.findMany({
    where: { trackingNo: document.trackingNo, id: { not: document.id } },
    include: {
      currentOffice: { select: officeSelect },
      events: {
        where: { action: 'ROUTED' },
        include: { toOffice: { select: officeSelect } },
      },
    },
  })
  const siblingRouteEvents = siblings.flatMap((s) => s.events)
  const events = (document.events ?? []).map((event) => {
    if (event.action !== 'ROUTED') return event
    const eventTime = new Date(event.createdAt).getTime()
    const extra = siblingRouteEvents.filter((e) => {
      if (!e.toOffice) return false
      const sameTime = Math.abs(new Date(e.createdAt).getTime() - eventTime) <= 5000
      const sameActor = e.actedById === event.actedById
      const sameFrom = (e.fromOfficeId ?? null) === ((event as any).fromOfficeId ?? event.fromOffice?.id ?? null)
      const sameStatus = e.status === event.status
      const sameRemarks = (e.remarks ?? '') === (event.remarks ?? '')
      const sameInstructions = JSON.stringify(e.instructions ?? []) === JSON.stringify((event as any).instructions ?? [])
      return sameTime && sameActor && sameFrom && sameStatus && sameRemarks && sameInstructions
    })
    const toOffices = [event.toOffice, ...extra.map((e) => e.toOffice)]
      .filter((o): o is NonNullable<typeof o> => Boolean(o))
      .filter((o, i, arr) => arr.findIndex((x) => x.id === o.id) === i)
    const attentionTo = [...readInstructions((event as any).attentionTo), ...extra.flatMap((e) => readInstructions((e as any).attentionTo))]
      .filter((v, i, a) => a.indexOf(v) === i)
    return { ...event, toOffices, ...(attentionTo.length ? { attentionTo } : {}) }
  })

  const relatedCopies = [document, ...siblings]
    .map((d) => ({ id: d.id, status: d.status, pendingReceipt: d.pendingReceipt, currentOffice: d.currentOffice }))
    .filter((d, i, arr) => arr.findIndex((x) => x.id === d.id) === i)
    .sort((a, b) => (a.currentOffice?.code ?? '').localeCompare(b.currentOffice?.code ?? ''));

  // Companion docs (OBR, Voucher, IRS, etc.) are recorded once under the
  // tracking number; show the full chain on every shared-tracking copy.
  const companionDocs = await prisma.documentCompanionDoc.findMany({
    where: { document: { trackingNo: document.trackingNo } },
    include: { createdBy: { select: userSelect } },
    orderBy: { createdAt: 'asc' },
  })

  const [enriched] = await attachArrivedAt([{ ...document, events }])
  res.json({ document: { ...(enriched ?? { ...document, events }), relatedCopies, companionDocs } })
})

documentsRouter.patch('/:id', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid document id' })
    return
  }

  const existing = await prisma.document.findFirst({
    where: { AND: [{ id }, documentScope(await getViewer(req.user!))] },
  })
  if (!existing) {
    res.status(404).json({ error: 'Document not found' })
    return
  }

  const subject =
    req.body?.subject !== undefined ? String(req.body.subject).trim() : existing.subject
  if (!subject) {
    res.status(400).json({ error: 'Subject is required' })
    return
  }

  let valueUpdate: Prisma.Decimal | null | undefined
  if (req.body?.value !== undefined) {
    const parsedValue = parseValue(req.body.value)
    if (!parsedValue.ok) {
      res.status(400).json({ error: 'Invalid value' })
      return
    }
    valueUpdate = parsedValue.value
  }

  const docDate = req.body?.docDate ? new Date(String(req.body.docDate)) : existing.docDate
  if (Number.isNaN(docDate.getTime())) {
    res.status(400).json({ error: 'Invalid document date' })
    return
  }

  const document = await prisma.document.update({
    where: { id },
    data: {
      subject,
      docDate,
      docType: req.body?.docType !== undefined ? String(req.body.docType).trim() || null : existing.docType,
      ...(valueUpdate !== undefined ? { value: valueUpdate } : {}),
    },
    include: detailInclude,
  })

  res.json({ document })
})

type RoutedDestination = { toOfficeId: number; instructions: string[]; attentionTo?: string[] }

const ATTENTION_GROUPS: Array<{ chief: string; members: Record<string, string> }> = [
  { chief: 'SGOD', members: { SGOD: 'SGOD CHIEF', 'SGOD-EPS': 'EPS', PLANNING: 'PLANNING & RESEARCH', ME: 'M&E', HRD: 'HRD', SOC_MOB: 'SOCIAL MOBILIZATION', EDUC_FAC: 'EDUCATIONAL FACILITIES', DRRM: 'DRRM', SCHOOL_HEALTH: 'SCHOOL HEALTH AND NUTRITION', YOUTH: 'YOUTH FORMATION', LEARNER_WELLNESS: 'LEARNER WELLNESS OFFICER', ASDS_SGOD: 'ASDS SGOD' } },
  { chief: 'CID', members: { CID: 'CID CHIEF', 'CID-EPS': 'EPS', LRMDS: 'LRMDS', ALS: 'ALS', PSDS: 'PSDS' } },
  // AOV: with-instruction routes go to AOV chief; selected AOV sub-units become attention metadata.
  { chief: 'AOV', members: { AOV: 'ADMIN & GEN SERVICES (AOV)', PERSONNEL: 'HR', SUPPLY: 'PROPERTY & SUPPLY', CASH: 'CASH', PROCUREMENT: 'PROCUREMENT' } },
]

function collapseAttentionDestinations(
  selected: Array<{ id: number; code: string }>,
  commonInstructions: string[]
): RoutedDestination[] {
  const used = new Set<number>()
  const out: RoutedDestination[] = []

  for (const group of ATTENTION_GROUPS) {
    const matches = selected.filter((o) => group.members[o.code])
    if (matches.length === 0) continue
    // Special case: RECORDS can mean "SCHOOL HEAD" (real destination). Only treat as AOV attention when AOV context is explicit.
    for (const m of matches) used.add(m.id)
    const chief = selected.find((o) => o.code === group.chief) ?? matches.find((o) => o.code === group.chief)
    const attentionTo = matches
      .filter((o) => o.code !== group.chief)
      .map((o) => group.members[o.code] || o.code)
      .filter((v, i, a) => a.indexOf(v) === i)
    out.push({ toOfficeId: (chief ?? matches[0]).id, instructions: commonInstructions, attentionTo: attentionTo.length ? attentionTo : undefined, __chiefCode: group.chief } as any)
  }

  // AOV special-case: RECORDS may be selected as AOV sub-unit; collapse it only when AOV/chief or another AOV subunit is also selected.
  const aovContext = selected.some((o) => ['AOV', 'PERSONNEL', 'SUPPLY', 'CASH'].includes(o.code))
  const records = selected.find((o) => o.code === 'RECORDS')
  if (records && !used.has(records.id)) {
    if (aovContext) {
      const aovDest = out.find((d: any) => d.__chiefCode === 'AOV')
      if (aovDest) {
        const list = ((aovDest as any).attentionTo ?? []) as string[]
        if (!list.includes('RECORDS')) (aovDest as any).attentionTo = [...list, 'RECORDS']
        used.add(records.id)
      }
    }
    // else leave RECORDS as a normal destination (e.g. SCHOOL HEAD)
  }

  for (const office of selected) {
    if (used.has(office.id)) continue
    out.push({ toOfficeId: office.id, instructions: commonInstructions })
  }

  return out
}

documentsRouter.post('/:id/route', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid document id' })
    return
  }

  const user = req.user!
  const viewer = await getViewer(user)
  const osdsOffice = await prisma.office.findUnique({
    where: { code: 'OSDS' },
    select: { id: true },
  })

  const doc = await prisma.document.findUnique({
    where: { id },
    include: { currentOffice: { select: { id: true, code: true, kind: true } } },
  })
  if (!doc) {
    res.status(404).json({ error: 'Document not found' })
    return
  }
  if (doc.status === 'ARCHIVED' || doc.status === 'COMPLETED') {
    res.status(409).json({ error: 'Completed or archived documents cannot be routed' })
    return
  }
  if (!viewer.seesAll && doc.currentOfficeId !== viewer.officeId) {
    res.status(403).json({ error: 'This document is not currently with your office' })
    return
  }
  if (doc.pendingReceipt) {
    res.status(409).json({ error: 'Receive the document before routing it' })
    return
  }

  const fromOsds = doc.currentOffice?.code === 'OSDS'
  const fromSchool = doc.currentOffice?.kind === 'SCHOOL'
  const remarks = req.body?.remarks ? String(req.body.remarks).trim() : null
  const companionDocs = readCompanionDocs(req.body?.companionDocs)
  if (companionDocs === null) {
    res.status(400).json({ error: 'Invalid companion documents' })
    return
  }

  // A school can only submit to OSDS; it never picks an outcome at this step.
  if (fromSchool) {
    const toOfficeId = Number(req.body?.toOfficeId)
    if (!osdsOffice || toOfficeId !== osdsOffice.id) {
      res.status(400).json({ error: 'School submissions must be sent to OSDS' })
      return
    }

    await prisma.$transaction(async (tx) => {
      await tx.document.update({
        where: { id },
        data: { status: 'IN_TRANSIT', currentOfficeId: toOfficeId, pendingReceipt: true },
      })
      const event = await tx.documentEvent.create({
        data: {
          documentId: id,
          fromOfficeId: doc.currentOfficeId,
          toOfficeId,
          action: 'ROUTED',
          status: 'IN_TRANSIT',
          instructions: [],
          remarks,
          actedById: user.id,
        },
      })
      for (const item of companionDocs) {
        await tx.documentCompanionDoc.create({
          data: companionDocData(item, id, event.id, user.id),
        })
      }
    })

    res.json({ ok: true, created: [] })
    return
  }

  // Every division office routes with one of the five outcomes. OSDS alone
  // can also choose "With instruction", which opens the ACTION SLIP: several
  // destinations sharing one common set of instructions.
  const requested = req.body?.status
  if (requested === 'WITH_INSTRUCTION' && !fromOsds) {
    res.status(400).json({ error: 'Only OSDS can route a document with instructions' })
    return
  }
  const withInstruction = fromOsds && requested === 'WITH_INSTRUCTION'
  const chosen = ROUTE_STATUSES.find((candidate) => candidate === requested)
  if (!chosen && !withInstruction) {
    res.status(400).json({ error: 'Choose a valid status' })
    return
  }
  const status: DocStatus = withInstruction ? 'WITH_INSTRUCTION' : (chosen as DocStatus)

  // The first destination keeps the original document; every additional
  // destination gets an independent tracking copy.
  let destinations: RoutedDestination[]

  if (withInstruction) {
    const commonInstructions = readInstructions(req.body?.instructions)
    const rawRoutes = Array.isArray(req.body?.routes) ? req.body.routes : []
    const slipDestinations = (rawRoutes as unknown[])
      .map((raw: unknown): number => {
        const entry = raw as { toOfficeId?: unknown }
        return Number(entry?.toOfficeId)
      })
      .filter((officeId) => Number.isInteger(officeId) && officeId > 0)

    const uniqueIds = [...new Set(slipDestinations)]
    const selectedOffices = uniqueIds.length
      ? await prisma.office.findMany({ where: { id: { in: uniqueIds } }, select: { id: true, code: true } })
      : []

    // Backwards-compatible single-destination payload.
    if (selectedOffices.length === 0 && req.body?.toOfficeId) {
      const toOfficeId = Number(req.body.toOfficeId)
      if (Number.isInteger(toOfficeId) && toOfficeId > 0) {
        const one = await prisma.office.findUnique({ where: { id: toOfficeId }, select: { id: true, code: true } })
        if (one) selectedOffices.push(one)
      }
    }

    if (selectedOffices.length === 0) {
      res.status(400).json({ error: 'Choose at least one office or section on the action slip' })
      return
    }

    // SGOD/CID/AOV action-slip sub-units do not become separate DTS destinations.
    // Route to the chief office and keep selected sub-units as attention metadata.
    const collapsed = collapseAttentionDestinations(selectedOffices, commonInstructions)
    // If chief was not selected but sub-units were, ensure we route to chief office record.
    const chiefCodesNeeded = collapsed
      .map((d: any) => d.__chiefCode)
      .filter((c: any): c is string => Boolean(c) && !selectedOffices.some((o) => o.code === c))
    const chiefOffices = chiefCodesNeeded.length
      ? await prisma.office.findMany({ where: { code: { in: chiefCodesNeeded } }, select: { id: true, code: true } })
      : []
    destinations = collapsed.map((d: any) => {
      if (d.__chiefCode) {
        const chief = selectedOffices.find((o) => o.code === d.__chiefCode) ?? chiefOffices.find((o) => o.code === d.__chiefCode)
        return { toOfficeId: chief?.id ?? d.toOfficeId, instructions: d.instructions, attentionTo: d.attentionTo }
      }
      return { toOfficeId: d.toOfficeId, instructions: d.instructions, attentionTo: d.attentionTo }
    })
  } else {
    const toOfficeId = Number(req.body?.toOfficeId)
    if (!Number.isInteger(toOfficeId) || toOfficeId <= 0) {
      res.status(400).json({ error: 'Choose an office or school' })
      return
    }
    // Instructions only travel with the OSDS ACTION SLIP.
    destinations = [{ toOfficeId, instructions: [] }]
  }

  const targetOffices = await prisma.office.findMany({
    where: { id: { in: destinations.map((route) => route.toOfficeId) } },
    select: { id: true, code: true },
  })
  const targetById = new Map(targetOffices.map((office) => [office.id, office]))
  for (const route of destinations) {
    const office = targetById.get(route.toOfficeId)
    if (!office) {
      res.status(400).json({ error: 'Unknown office or school' })
      return
    }
    if (fromOsds && office.code === 'OSDS') {
      res.status(400).json({ error: 'OSDS cannot route a document to itself' })
      return
    }
    if (route.toOfficeId === doc.currentOfficeId) {
      res.status(400).json({ error: 'Choose a different office or school' })
      return
    }
  }

  const createdIds = await prisma.$transaction(async (tx) => {
    const copies: number[] = []
    let firstEventId: number | null = null

    for (let index = 0; index < destinations.length; index += 1) {
      const route = destinations[index]

      if (index === 0) {
        // A routed document is not with the destination yet: it waits in
        // their Incoming tab until someone there receives it.
        await tx.document.update({
          where: { id },
          data: { status, currentOfficeId: route.toOfficeId, pendingReceipt: true },
        })
        const event = await tx.documentEvent.create({
          data: {
            documentId: id,
            fromOfficeId: doc.currentOfficeId,
            toOfficeId: route.toOfficeId,
            action: 'ROUTED',
            status,
            instructions: route.instructions,
            attentionTo: route.attentionTo && route.attentionTo.length ? route.attentionTo : undefined,
            remarks,
            actedById: user.id,
          },
        })
        firstEventId = event.id
      } else {
        // Every destination shares the original tracking number.
        const copy = await tx.document.create({
          data: {
            trackingNo: doc.trackingNo,
            docType: doc.docType,
            subject: doc.subject,
            content: doc.content,
            docDate: doc.docDate,
            value: doc.value,
            status,
            currentOfficeId: route.toOfficeId,
            createdById: doc.createdById,
            pendingReceipt: true,
          },
        })
        await tx.documentEvent.create({
          data: {
            documentId: copy.id,
            fromOfficeId: doc.currentOfficeId,
            toOfficeId: route.toOfficeId,
            action: 'ROUTED',
            status,
            instructions: route.instructions,
            attentionTo: route.attentionTo && route.attentionTo.length ? route.attentionTo : undefined,
            remarks,
            actedById: user.id,
          },
        })
        copies.push(copy.id)
      }
    }

    for (const item of companionDocs) {
      await tx.documentCompanionDoc.create({
        data: companionDocData(item, id, firstEventId, user.id),
      })
    }

    return copies
  })

  await writeAuditLog(prisma, req, { action: 'DOCUMENT_ROUTED', entityType: 'document', entityId: doc.id, documentId: doc.id, trackingNo: doc.trackingNo, details: { status: (req.body as any)?.status, destinations: createdIds.length, companionDocs: companionDocs.map((c) => c.kind), remarks: (req.body as any)?.remarks ?? null } })
  res.json({ ok: true, created: createdIds })
})

// Record a companion document (OBR, Voucher, IRS, etc.) while the document is
// on hand, without routing it. This covers e.g. Accounting preparing a Voucher
// after receiving the OBR from Budget.
documentsRouter.post('/:id/companion-docs', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid document id' })
    return
  }
  const user = req.user!
  const viewer = await getViewer(user)
  const doc = await prisma.document.findFirst({
    where: { AND: [{ id }, documentScope(viewer)] },
  })
  if (!doc) {
    res.status(404).json({ error: 'Document not found' })
    return
  }
  if (doc.status === 'COMPLETED' || doc.status === 'ARCHIVED') {
    res.status(409).json({ error: 'Completed or archived documents cannot be updated' })
    return
  }
  if (!viewer.seesAll && doc.currentOfficeId !== viewer.officeId) {
    res.status(403).json({ error: 'This document is not currently with your office' })
    return
  }

  const entry = readCompanionDocs([req.body ?? {}])
  if (!entry || entry.length !== 1) {
    res.status(400).json({ error: 'Invalid companion document' })
    return
  }

  const created = await prisma.documentCompanionDoc.create({
    data: companionDocData(entry[0], id, null, user.id),
    include: { createdBy: { select: userSelect } },
  })
  await writeAuditLog(prisma, req, {
    action: 'COMPANION_DOC_ADDED',
    entityType: 'document',
    entityId: doc.id,
    documentId: doc.id,
    trackingNo: doc.trackingNo,
    details: { kind: created.kind, referenceNo: created.referenceNo, amount: created.amount?.toString() ?? null },
  })
  res.status(201).json({ companionDoc: created })
})

documentsRouter.delete('/:id/companion-docs/:companionId', async (req, res) => {
  const id = parseId(req.params.id)
  const companionId = parseId(req.params.companionId)
  if (!id || !companionId) {
    res.status(400).json({ error: 'Invalid id' })
    return
  }
  const user = req.user!
  const viewer = await getViewer(user)
  const existing = await prisma.documentCompanionDoc.findFirst({
    where: { id: companionId, documentId: id },
    include: { document: { select: { trackingNo: true, status: true } } },
  })
  if (!existing) {
    res.status(404).json({ error: 'Companion document not found' })
    return
  }
  if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN' && existing.createdById !== user.id) {
    res.status(403).json({ error: 'You can only remove entries you recorded' })
    return
  }
  await prisma.documentCompanionDoc.delete({ where: { id: companionId } })
  await writeAuditLog(prisma, req, {
    action: 'COMPANION_DOC_REMOVED',
    entityType: 'document',
    entityId: id,
    documentId: id,
    trackingNo: existing.document.trackingNo,
    details: { kind: existing.kind, referenceNo: existing.referenceNo },
  })
  res.json({ ok: true })
})

documentsRouter.post('/:id/receive', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid document id' })
    return
  }

  const user = req.user!
  const viewer = await getViewer(user)
  const doc = await prisma.document.findUnique({ where: { id } })
  if (!doc) {
    res.status(404).json({ error: 'Document not found' })
    return
  }
  if (doc.status === 'ARCHIVED' || doc.status === 'COMPLETED') {
    res.status(409).json({ error: 'This document is already closed' })
    return
  }
  if (!viewer.officeId || doc.currentOfficeId !== viewer.officeId) {
    res.status(403).json({ error: 'This document is not addressed to your office' })
    return
  }
  if (!doc.pendingReceipt) {
    res.status(409).json({ error: 'This document has already been received' })
    return
  }

  const remarks = req.body?.remarks ? String(req.body.remarks).trim() : null

  // A document received back by the office that made it is "On hand"; a
  // document received by any other office or school is "Received".
  const creator = await prisma.user.findUnique({
    where: { id: doc.createdById },
    select: { officeId: true },
  })
  const nextStatus: DocStatus =
    creator?.officeId && creator.officeId === doc.currentOfficeId ? 'ON_HAND' : 'RECEIVED'

  // Record who sent it so the report can show "received from <office>".
  const lastRoute = await prisma.documentEvent.findFirst({
    where: {
      documentId: id,
      action: 'ROUTED',
      toOfficeId: doc.currentOfficeId,
    },
    orderBy: { createdAt: 'desc' },
    select: { fromOfficeId: true },
  })

  await prisma.$transaction([
    prisma.document.update({
      where: { id },
      data: { status: nextStatus, pendingReceipt: false },
    }),
    prisma.documentEvent.create({
      data: {
        documentId: id,
        fromOfficeId: lastRoute?.fromOfficeId ?? null,
        toOfficeId: doc.currentOfficeId,
        action: 'RECEIVED',
        status: nextStatus,
        remarks: remarks ?? 'Document received',
        actedById: user.id,
      },
    }),
  ])

  await writeAuditLog(prisma, req, { action: 'DOCUMENT_RECEIVED', entityType: 'document', entityId: id, documentId: id, trackingNo: doc.trackingNo, details: { status: nextStatus, remarks: remarks ?? null } })
  res.json({ ok: true })
})

documentsRouter.post('/:id/complete', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid document id' })
    return
  }

  const user = req.user!
  const viewer = await getViewer(user)
  const doc = await prisma.document.findUnique({ where: { id } })
  if (!doc) {
    res.status(404).json({ error: 'Document not found' })
    return
  }
  if (doc.status === 'ARCHIVED' || doc.status === 'COMPLETED') {
    res.json({ ok: true })
    return
  }
  if (!viewer.seesAll && doc.currentOfficeId !== viewer.officeId) {
    res.status(403).json({ error: 'This document is not currently with your office' })
    return
  }
  if (doc.pendingReceipt) {
    res.status(409).json({ error: 'Receive the document before completing it' })
    return
  }

  const remarks = req.body?.remarks ? String(req.body.remarks).trim() : null

  await prisma.$transaction([
    prisma.document.update({
      where: { id },
      data: { status: 'COMPLETED', completedAt: new Date(), pendingReceipt: false },
    }),
    prisma.documentEvent.create({
      data: {
        documentId: id,
        fromOfficeId: doc.currentOfficeId,
        action: 'COMPLETED',
        status: 'COMPLETED',
        remarks: remarks ?? 'Document completed',
        actedById: user.id,
      },
    }),
  ])

  await writeAuditLog(prisma, req, { action: 'DOCUMENT_COMPLETED', entityType: 'document', entityId: id, documentId: id, trackingNo: doc.trackingNo, details: { remarks: (req.body as any)?.remarks ?? null } })
  res.json({ ok: true })
})

documentsRouter.post('/:id/archive', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid document id' })
    return
  }

  const user = req.user!
  const viewer = await getViewer(user)
  const doc = await prisma.document.findUnique({ where: { id } })
  if (!doc) {
    res.status(404).json({ error: 'Document not found' })
    return
  }
  if (!viewer.seesAll && doc.currentOfficeId !== viewer.officeId) {
    res.status(403).json({ error: 'This document is not currently with your office' })
    return
  }
  if (doc.status === 'ARCHIVED') {
    res.json({ ok: true })
    return
  }
  if (doc.pendingReceipt) {
    res.status(409).json({ error: 'Receive the document before archiving it' })
    return
  }

  await prisma.$transaction([
    prisma.document.update({
      where: { id },
      data: { status: 'ARCHIVED', archivedAt: new Date(), pendingReceipt: false },
    }),
    prisma.documentEvent.create({
      data: {
        documentId: id,
        fromOfficeId: doc.currentOfficeId,
        action: 'ARCHIVED',
        status: 'ARCHIVED',
        remarks: 'Document archived',
        actedById: user.id,
      },
    }),
  ])

  await writeAuditLog(prisma, req, { action: 'DOCUMENT_ARCHIVED', entityType: 'document', entityId: id, documentId: id, trackingNo: doc.trackingNo, details: null })
  res.json({ ok: true })
})

documentsRouter.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid document id' })
    return
  }

  const doc = await prisma.document.findFirst({
    where: { AND: [{ id }, documentScope(await getViewer(req.user!))] },
  })
  if (!doc) {
    res.status(404).json({ error: 'Document not found' })
    return
  }

  await prisma.document.delete({ where: { id } })
  res.status(204).end()
})
