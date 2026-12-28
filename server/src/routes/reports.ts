import { Router } from 'express'
import { Prisma } from '@prisma/client'
import { prisma } from '../db.js'
import { requireAuth } from '../auth.js'
import { getViewer } from '../scope.js'

export const reportsRouter = Router()
reportsRouter.use(requireAuth)

const officeSelect = { id: true, code: true, name: true, kind: true, color: true, parentId: true }
const userSelect = { id: true, fullName: true }

const REPORT_KINDS = ['received', 'routed', 'completed', 'archived'] as const
type ReportKind = (typeof REPORT_KINDS)[number]

type CountRow = { officeId: number | null; count: bigint | number }
type TypeCountRow = { officeId: number | null; type: string | null; count: bigint | number }
export type TypeCount = { type: string; count: number }
type Totals = {
  received: number
  routed: number
  completed: number
  archived: number
  onHand: number
  awaiting: number
  receivedByType: TypeCount[]
  routedByType: TypeCount[]
}

function parseId(raw: string): number | null {
  const id = Number(raw)
  return Number.isInteger(id) && id > 0 ? id : null
}

function toCount(value: bigint | number | null | undefined): number {
  if (value === null || value === undefined) return 0
  return typeof value === 'bigint' ? Number(value) : value
}

function countsByOffice(rows: CountRow[]): Map<number, number> {
  const map = new Map<number, number>()
  for (const row of rows) {
    if (row.officeId === null) continue
    map.set(Number(row.officeId), toCount(row.count))
  }
  return map
}

function emptyTotals(): Totals {
  return {
    received: 0,
    routed: 0,
    completed: 0,
    archived: 0,
    onHand: 0,
    awaiting: 0,
    receivedByType: [],
    routedByType: [],
  }
}

/** Group raw SQL type rows into a sorted per-office breakdown. */
function typeCountsByOffice(rows: TypeCountRow[]): Map<number, TypeCount[]> {
  const grouped = new Map<number, Map<string, number>>()
  for (const row of rows) {
    if (row.officeId === null || row.officeId === undefined) continue
    const type = String(row.type ?? '').trim() || 'OTHERS'
    const officeId = Number(row.officeId)
    let byType = grouped.get(officeId)
    if (!byType) {
      byType = new Map<string, number>()
      grouped.set(officeId, byType)
    }
    byType.set(type, (byType.get(type) ?? 0) + toCount(row.count))
  }
  const result = new Map<number, TypeCount[]>()
  for (const [officeId, byType] of grouped) {
    result.set(
      officeId,
      [...byType]
        .map(([type, count]) => ({ type, count }))
        .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type))
    )
  }
  return result
}

/** Merge each office breakdown into one division-wide breakdown. */
function mergeTypeCounts(maps: Map<number, TypeCount[]>[]): TypeCount[] {
  const merged = new Map<string, number>()
  for (const map of maps) {
    for (const counts of map.values()) {
      for (const { type, count } of counts) merged.set(type, (merged.get(type) ?? 0) + count)
    }
  }
  return [...merged]
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type))
}

type MonthlyRawRow = { label: string | null; month: number | bigint; count: bigint | number }
type OfficeMonthlyRow = {
  officeId: number | bigint
  code: string
  name: string
  month: number | bigint
  count: bigint | number
}
type StatusMonthlyRow = { status: string | null; month: number | bigint; count: bigint | number }

type MonthlyRow = { key: string; label: string; detail: string | null; months: number[]; total: number }
type MonthlyMatrix = { rows: MonthlyRow[]; totals: number[]; grandTotal: number }

const STATUS_LABELS: Record<string, string> = {
  SIGNED: 'Signed',
  DISSEMINATED: 'Disseminated',
  FOR_REVISION: 'For revision',
  UNSIGNED: 'Unsigned',
  UNSIGNED_FOR_PROCESSING: 'Unsigned for processing',
  FOR_SIGNATURE_APPROVAL: 'For signature / approval',
  FOR_APPROPRIATE_ACTION: 'For appropriate action',
  WITH_INSTRUCTION: 'With instruction',
  IN_TRANSIT: 'In transit',
}

// Preferred display order for the routed-status table; unknown statuses follow.
const STATUS_ORDER = [
  'SIGNED',
  'DISSEMINATED',
  'FOR_REVISION',
  'UNSIGNED',
  'UNSIGNED_FOR_PROCESSING',
  'FOR_SIGNATURE_APPROVAL',
  'FOR_APPROPRIATE_ACTION',
  'WITH_INSTRUCTION',
  'IN_TRANSIT',
]

function blankMonths(): number[] {
  return Array.from({ length: 12 }, () => 0)
}

function addMonth(months: number[], month: number, count: number) {
  const index = Math.trunc(month) - 1
  if (index >= 0 && index < 12) months[index] += count
}

function finishRow(key: string, label: string, months: number[], detail?: string | null): MonthlyRow {
  return {
    key,
    label,
    detail: detail ?? null,
    months,
    total: months.reduce((sum, value) => sum + value, 0),
  }
}

function buildMatrix(rows: MonthlyRow[]): MonthlyMatrix {
  const totals = blankMonths()
  for (const row of rows) {
    row.months.forEach((value, index) => {
      totals[index] += value
    })
  }
  return {
    rows,
    totals,
    grandTotal: totals.reduce((sum, value) => sum + value, 0),
  }
}

/**
 * Month-by-month matrices for the Summary screen:
 *   - received:    documents received, by document type
 *   - routedPerOffice: documents routed out, by office
 *   - routedStatus: routed documents, by outcome status
 *
 * The month is taken from when the event happened. `year` defaults to the most
 * recent year with activity. OSDS/admin can optionally narrow everything to one
 * office with `officeId`; everyone else is always limited to their own office.
 */
reportsRouter.get('/monthly', async (req, res) => {
  const viewer = await getViewer(req.user!)
  const currentYear = new Date().getFullYear()

  const yearRows = await prisma.$queryRaw<Array<{ year: bigint | number }>>`
    SELECT DISTINCT YEAR(createdAt) AS year
    FROM document_events
    WHERE action IN ('RECEIVED', 'ROUTED')
    ORDER BY year DESC
  `
  const years = [...new Set([...yearRows.map((row) => Number(row.year)), currentYear])]
    .filter((year) => Number.isFinite(year) && year > 0)
    .sort((a, b) => b - a)

  const requestedYear = Number(req.query.year)
  const year =
    Number.isInteger(requestedYear) && requestedYear >= 2000 && requestedYear <= 3000
      ? requestedYear
      : (years[0] ?? currentYear)

  let officeId: number | null = null
  if (!viewer.seesAll) {
    officeId = viewer.officeId
  } else if (req.query.officeId) {
    officeId = parseId(String(req.query.officeId))
  }

  const receivedRows = officeId
    ? await prisma.$queryRaw<MonthlyRawRow[]>`
        SELECT label, month, COUNT(*) AS count
        FROM (
          SELECT COALESCE(NULLIF(TRIM(d.docType), ''), 'OTHERS') AS label,
                 MONTH(e.createdAt) AS month,
                 e.documentId
          FROM document_events e
          JOIN documents d ON d.id = e.documentId
          WHERE e.action = 'RECEIVED' AND YEAR(e.createdAt) = ${year} AND e.toOfficeId = ${officeId}
          UNION
          SELECT COALESCE(NULLIF(TRIM(d.docType), ''), 'OTHERS') AS label,
                 MONTH(e.createdAt) AS month,
                 e.documentId
          FROM document_events e
          JOIN documents d ON d.id = e.documentId
          WHERE e.action = 'ROUTED' AND YEAR(e.createdAt) = ${year}
            AND e.toOfficeId = ${officeId} AND d.pendingReceipt = false
            AND NOT EXISTS (
              SELECT 1 FROM document_events r
              WHERE r.documentId = e.documentId
                AND r.action = 'RECEIVED' AND r.toOfficeId = e.toOfficeId
            )
        ) AS receipts
        GROUP BY label, month
      `
    : await prisma.$queryRaw<MonthlyRawRow[]>`
        SELECT label, month, COUNT(*) AS count
        FROM (
          SELECT COALESCE(NULLIF(TRIM(d.docType), ''), 'OTHERS') AS label,
                 MONTH(e.createdAt) AS month,
                 e.documentId
          FROM document_events e
          JOIN documents d ON d.id = e.documentId
          WHERE e.action = 'RECEIVED' AND YEAR(e.createdAt) = ${year}
          UNION
          SELECT COALESCE(NULLIF(TRIM(d.docType), ''), 'OTHERS') AS label,
                 MONTH(e.createdAt) AS month,
                 e.documentId
          FROM document_events e
          JOIN documents d ON d.id = e.documentId
          WHERE e.action = 'ROUTED' AND YEAR(e.createdAt) = ${year}
            AND e.toOfficeId IS NOT NULL AND d.pendingReceipt = false
            AND NOT EXISTS (
              SELECT 1 FROM document_events r
              WHERE r.documentId = e.documentId
                AND r.action = 'RECEIVED' AND r.toOfficeId = e.toOfficeId
            )
        ) AS receipts
        GROUP BY label, month
      `

  const receivedByLabel = new Map<string, number[]>()
  for (const row of receivedRows) {
    const label = row.label ?? 'OTHERS'
    const months = receivedByLabel.get(label) ?? blankMonths()
    addMonth(months, Number(row.month), toCount(row.count))
    receivedByLabel.set(label, months)
  }
  const receivedMatrix = buildMatrix(
    [...receivedByLabel.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, months]) => finishRow(label, label, months))
  )

  const routedRows = officeId
    ? await prisma.$queryRaw<OfficeMonthlyRow[]>`
        SELECT o.id AS officeId, o.code, o.name, MONTH(e.createdAt) AS month, COUNT(*) AS count
        FROM document_events e
        JOIN offices o ON o.id = e.fromOfficeId
        WHERE e.action = 'ROUTED' AND YEAR(e.createdAt) = ${year} AND e.fromOfficeId = ${officeId}
        GROUP BY o.id, o.code, o.name, month
      `
    : await prisma.$queryRaw<OfficeMonthlyRow[]>`
        SELECT o.id AS officeId, o.code, o.name, MONTH(e.createdAt) AS month, COUNT(*) AS count
        FROM document_events e
        JOIN offices o ON o.id = e.fromOfficeId
        WHERE e.action = 'ROUTED' AND YEAR(e.createdAt) = ${year} AND o.kind = 'DIVISION_OFFICE'
        GROUP BY o.id, o.code, o.name, month
      `

  const routedByOffice = new Map<string, { code: string; name: string; months: number[] }>()
  for (const row of routedRows) {
    const key = String(row.officeId)
    const entry = routedByOffice.get(key) ?? {
      code: row.code,
      name: row.name,
      months: blankMonths(),
    }
    addMonth(entry.months, Number(row.month), toCount(row.count))
    routedByOffice.set(key, entry)
  }
  const routedOfficeMatrix = buildMatrix(
    [...routedByOffice.entries()]
      .sort(([, a], [, b]) => a.code.localeCompare(b.code))
      .map(([key, entry]) => finishRow(key, entry.code, entry.months, entry.name))
  )

  const statusRows = officeId
    ? await prisma.$queryRaw<StatusMonthlyRow[]>`
        SELECT e.status, MONTH(e.createdAt) AS month, COUNT(*) AS count
        FROM document_events e
        WHERE e.action = 'ROUTED' AND YEAR(e.createdAt) = ${year}
          AND e.fromOfficeId = ${officeId} AND e.status IS NOT NULL
        GROUP BY e.status, month
      `
    : await prisma.$queryRaw<StatusMonthlyRow[]>`
        SELECT e.status, MONTH(e.createdAt) AS month, COUNT(*) AS count
        FROM document_events e
        WHERE e.action = 'ROUTED' AND YEAR(e.createdAt) = ${year}
          AND e.status IS NOT NULL
        GROUP BY e.status, month
      `

  const byStatus = new Map<string, number[]>()
  for (const row of statusRows) {
    if (!row.status) continue
    const months = byStatus.get(row.status) ?? blankMonths()
    addMonth(months, Number(row.month), toCount(row.count))
    byStatus.set(row.status, months)
  }
  const statusMatrix = buildMatrix(
    [...byStatus.entries()]
      .sort(([a], [b]) => {
        const ai = STATUS_ORDER.indexOf(a)
        const bi = STATUS_ORDER.indexOf(b)
        if (ai !== -1 && bi !== -1) return ai - bi
        if (ai !== -1) return -1
        if (bi !== -1) return 1
        return a.localeCompare(b)
      })
      .map(([status, months]) => finishRow(status, STATUS_LABELS[status] ?? status, months))
  )

  res.json({
    year,
    years,
    seesAll: viewer.seesAll,
    officeId,
    received: receivedMatrix,
    routedPerOffice: routedOfficeMatrix,
    routedStatus: statusMatrix,
  })
})

/**
 * Per-office totals for the Office Summary report.
 *
 * - received:  distinct documents this office has ever received
 * - routed:    distinct documents this office has sent out
 * - completed: distinct documents this office has completed
 * - archived:  distinct documents this office has archived
 * - onHand:    documents currently held, already received
 * - awaiting:  documents currently addressed to it, not yet received
 *
 * OSDS/admin can see every office. Everyone else only ever sees their own.
 */
reportsRouter.get('/offices', async (req, res) => {
  const viewer = await getViewer(req.user!)
  const requestedKind = String(req.query.kind ?? 'DIVISION_OFFICE').toUpperCase()
  const kind =
    requestedKind === 'ALL'
      ? null
      : requestedKind === 'SCHOOL'
        ? 'SCHOOL'
        : 'DIVISION_OFFICE'

  const offices = await prisma.office.findMany({
    where: {
      ...(viewer.seesAll && kind ? { kind } : {}),
      ...(viewer.seesAll ? {} : { id: viewer.officeId ?? -1 }),
    },
    select: officeSelect,
    orderBy: [{ code: 'asc' }],
  })

  const ids = offices.map((office) => office.id)
  if (ids.length === 0) {
    res.json({ offices: [], totals: emptyTotals() })
    return
  }

  const idList = Prisma.join(ids)

  const [
    receivedRows,
    routedRows,
    completedRows,
    archivedRows,
    onHandRows,
    awaitingRows,
    receivedTypeRows,
    routedTypeRows,
  ] = await Promise.all([
      prisma.$queryRaw<CountRow[]>`
        SELECT officeId, COUNT(DISTINCT documentId) AS count
        FROM (
          SELECT toOfficeId AS officeId, documentId
          FROM document_events
          WHERE action = 'RECEIVED' AND toOfficeId IN (${idList})
          UNION
          SELECT e.toOfficeId AS officeId, e.documentId
          FROM document_events e
          JOIN documents d ON d.id = e.documentId
          WHERE e.action = 'ROUTED'
            AND e.toOfficeId IN (${idList})
            AND d.pendingReceipt = false
        ) AS receipts
        GROUP BY officeId
      `,
      prisma.$queryRaw<CountRow[]>`
        SELECT fromOfficeId AS officeId, COUNT(DISTINCT documentId) AS count
        FROM document_events
        WHERE action = 'ROUTED' AND fromOfficeId IN (${idList})
        GROUP BY fromOfficeId
      `,
      prisma.$queryRaw<CountRow[]>`
        SELECT fromOfficeId AS officeId, COUNT(DISTINCT documentId) AS count
        FROM document_events
        WHERE action = 'COMPLETED' AND fromOfficeId IN (${idList})
        GROUP BY fromOfficeId
      `,
      prisma.$queryRaw<CountRow[]>`
        SELECT fromOfficeId AS officeId, COUNT(DISTINCT documentId) AS count
        FROM document_events
        WHERE action = 'ARCHIVED' AND fromOfficeId IN (${idList})
        GROUP BY fromOfficeId
      `,
      prisma.$queryRaw<CountRow[]>`
        SELECT currentOfficeId AS officeId, COUNT(*) AS count
        FROM documents
        WHERE currentOfficeId IN (${idList})
          AND pendingReceipt = false
          AND status NOT IN ('COMPLETED', 'ARCHIVED')
        GROUP BY currentOfficeId
      `,
      prisma.$queryRaw<CountRow[]>`
        SELECT currentOfficeId AS officeId, COUNT(*) AS count
        FROM documents
        WHERE currentOfficeId IN (${idList})
          AND pendingReceipt = true
          AND status NOT IN ('COMPLETED', 'ARCHIVED')
        GROUP BY currentOfficeId
      `,
      prisma.$queryRaw<TypeCountRow[]>`
        SELECT officeId, label AS type, COUNT(DISTINCT documentId) AS count
        FROM (
          SELECT e.toOfficeId AS officeId, e.documentId,
                 COALESCE(NULLIF(TRIM(d.docType), ''), 'OTHERS') AS label
          FROM document_events e
          JOIN documents d ON d.id = e.documentId
          WHERE e.action = 'RECEIVED' AND e.toOfficeId IN (${idList})
          UNION
          SELECT e.toOfficeId AS officeId, e.documentId,
                 COALESCE(NULLIF(TRIM(d.docType), ''), 'OTHERS') AS label
          FROM document_events e
          JOIN documents d ON d.id = e.documentId
          WHERE e.action = 'ROUTED'
            AND e.toOfficeId IN (${idList})
            AND d.pendingReceipt = false
        ) AS receipts
        GROUP BY officeId, label
      `,
      prisma.$queryRaw<TypeCountRow[]>`
        SELECT e.fromOfficeId AS officeId,
               COALESCE(NULLIF(TRIM(d.docType), ''), 'OTHERS') AS type,
               COUNT(DISTINCT e.documentId) AS count
        FROM document_events e
        JOIN documents d ON d.id = e.documentId
        WHERE e.action = 'ROUTED' AND e.fromOfficeId IN (${idList})
        GROUP BY e.fromOfficeId, COALESCE(NULLIF(TRIM(d.docType), ''), 'OTHERS')
      `,
    ])

  const received = countsByOffice(receivedRows)
  const routed = countsByOffice(routedRows)
  const completed = countsByOffice(completedRows)
  const archived = countsByOffice(archivedRows)
  const onHand = countsByOffice(onHandRows)
  const awaiting = countsByOffice(awaitingRows)
  const receivedTypes = typeCountsByOffice(receivedTypeRows)
  const routedTypes = typeCountsByOffice(routedTypeRows)

  const totals = emptyTotals()
  totals.receivedByType = mergeTypeCounts([receivedTypes])
  totals.routedByType = mergeTypeCounts([routedTypes])
  const summaries = offices.map((office) => {
    const summary = {
      ...office,
      received: received.get(office.id) ?? 0,
      routed: routed.get(office.id) ?? 0,
      completed: completed.get(office.id) ?? 0,
      archived: archived.get(office.id) ?? 0,
      onHand: onHand.get(office.id) ?? 0,
      awaiting: awaiting.get(office.id) ?? 0,
      receivedByType: receivedTypes.get(office.id) ?? [],
      routedByType: routedTypes.get(office.id) ?? [],
    }
    totals.received += summary.received
    totals.routed += summary.routed
    totals.completed += summary.completed
    totals.archived += summary.archived
    totals.onHand += summary.onHand
    totals.awaiting += summary.awaiting
    return summary
  })

  res.json({ offices: summaries, totals })
})

/**
 * The documents behind one summary figure. `kind` decides which event is used
 * to match the office: received (`toOfficeId`), or routed/completed/archived
 * (`fromOfficeId`). The most recent matching event is returned with each row so
 * the UI can show when it happened and with whom.
 */
reportsRouter.get('/offices/:id/documents', async (req, res) => {
  const officeId = parseId(req.params.id)
  if (!officeId) {
    res.status(400).json({ error: 'Invalid office id' })
    return
  }

  const viewer = await getViewer(req.user!)
  if (!viewer.seesAll && viewer.officeId !== officeId) {
    res.status(403).json({ error: 'You can only view your own office summary' })
    return
  }

  const office = await prisma.office.findUnique({ where: { id: officeId }, select: officeSelect })
  if (!office) {
    res.status(404).json({ error: 'Office not found' })
    return
  }

  const docType = String(req.query.docType ?? '').trim()

  const requestedKind = String(req.query.kind ?? 'received')
  if (!REPORT_KINDS.includes(requestedKind as ReportKind)) {
    res.status(400).json({ error: 'Choose received, routed, completed, or archived' })
    return
  }
  const kind = requestedKind as ReportKind

  const page = Math.max(1, Number(req.query.page ?? 1) || 1)
  const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize ?? 20) || 20))

  let where: Prisma.DocumentWhereInput
  let eventFilter: Prisma.DocumentEventWhereInput

  if (kind === 'received') {
    // A RECEIVED event is the real record of acceptance. Older/seeded rows may
    // have been routed in and marked received without an event, so also accept
    // documents that were routed to this office and are no longer waiting.
    eventFilter = {
      OR: [
        { action: 'RECEIVED', toOfficeId: officeId },
        { action: 'ROUTED', toOfficeId: officeId },
      ],
    }
    where = {
      OR: [
        { events: { some: { action: 'RECEIVED', toOfficeId: officeId } } },
        {
          pendingReceipt: false,
          events: { some: { action: 'ROUTED', toOfficeId: officeId } },
        },
      ],
    }
  } else if (kind === 'routed') {
    eventFilter = { action: 'ROUTED', fromOfficeId: officeId }
    where = { events: { some: eventFilter } }
  } else if (kind === 'completed') {
    eventFilter = { action: 'COMPLETED', fromOfficeId: officeId }
    where = { events: { some: eventFilter } }
  } else {
    eventFilter = { action: 'ARCHIVED', fromOfficeId: officeId }
    where = { events: { some: eventFilter } }
  }

  if (docType) where = { AND: [where, { docType }] }

  const [total, items] = await prisma.$transaction([
    prisma.document.count({ where }),
    prisma.document.findMany({
      where,
      include: {
        currentOffice: { select: officeSelect },
        createdBy: { select: userSelect },
        _count: { select: { events: { where: { action: 'ROUTED' } } } },
        events: {
          where: eventFilter,
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            fromOffice: { select: officeSelect },
            toOffice: { select: officeSelect },
            actedBy: { select: userSelect },
          },
        },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ])

  res.json({ office, items, total, page, pageSize })
})

/**
 * Printable ARTA/SLA compliance summary.
 * SLA start = when document was routed/arrived at office (ROUTED event; CREATED fallback).
 * No pause/stop rules (except weekends/holidays) for now.
 */
reportsRouter.get('/compliance', async (req, res) => {
  const viewer = await getViewer(req.user!)
  const currentYear = new Date().getFullYear()
  const requestedYear = Number(req.query.year)
  const year = Number.isInteger(requestedYear) && requestedYear >= 2000 && requestedYear <= 3000 ? requestedYear : currentYear

  let officeId: number | null = null
  if (!viewer.seesAll) officeId = viewer.officeId
  else if (req.query.officeId) officeId = parseId(String(req.query.officeId))

  const offices = await prisma.office.findMany({
    where: { ...(viewer.seesAll ? { kind: 'DIVISION_OFFICE' } : { id: viewer.officeId ?? -1 }) },
    select: officeSelect,
    orderBy: [{ code: 'asc' }],
  })
  const officeIds = officeId ? [officeId] : offices.map((o) => o.id)

  // Routed arrivals in selected year (SLA start point)
  const arrivals = await prisma.documentEvent.findMany({
    where: {
      action: { in: ['ROUTED', 'CREATED'] },
      toOfficeId: { in: officeIds.length ? officeIds : [-1] },
      createdAt: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) },
    },
    select: { documentId: true, toOfficeId: true, action: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  })
  // keep latest arrival per document+office, prefer ROUTED over CREATED
  const arrivalMap = new Map<string, Date>()
  for (const a of arrivals) {
    if (!a.toOfficeId) continue
    const key = a.documentId + ':' + a.toOfficeId
    if (!arrivalMap.has(key)) arrivalMap.set(key, a.createdAt)
  }

  const docIds = [...new Set(arrivals.map((a) => a.documentId))]
  const docs = docIds.length ? await prisma.document.findMany({
    where: { id: { in: docIds } },
    select: { id: true, trackingNo: true, docType: true, status: true, completedAt: true, archivedAt: true, currentOfficeId: true, pendingReceipt: true, createdAt: true },
  }) : []
  const docMap = new Map(docs.map((d) => [d.id, d]))

  const docTypes = [...new Set(docs.map((d) => d.docType).filter((v): v is string => Boolean(v)))]
  const slaRows = docTypes.length ? await prisma.documentType.findMany({ where: { name: { in: docTypes } }, select: { name: true, slaDays: true } }) : []
  const slaMap = new Map(slaRows.map((r) => [r.name, r.slaDays]))
  const holidays = await (prisma as any).holiday.findMany({ select: { date: true } }).catch(() => [])
  const holidaySet = new Set((holidays as Array<{ date: Date }>).map((h) => { const d = new Date(h.date); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0') }))

  // Minimal working-day diff (end of day due) matching server/src/sla.ts
  function isWork(d: Date) { const dow=d.getDay(); if(dow===0||dow===6) return false; const ymd=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); return !holidaySet.has(ymd); }
  function addWorkDays(start: Date, days: number) { const d=new Date(start); d.setHours(0,0,0,0); let rem=Math.max(0,Math.floor(days)); while(rem>0){ d.setDate(d.getDate()+1); if(isWork(d)) rem--; } d.setHours(23,59,59,999); return d; }

  type Row = { officeId:number; code:string; name:string; received:number; completedOnTime:number; completedLate:number; pendingOnTime:number; pendingOverdue:number; noSla:number }
  const byOffice = new Map<number, Row>()
  for (const o of offices.filter((x)=>officeIds.includes(x.id))) byOffice.set(o.id, { officeId:o.id, code:o.code, name:o.name, received:0, completedOnTime:0, completedLate:0, pendingOnTime:0, pendingOverdue:0, noSla:0 })

  for (const [key, arrivedAt] of arrivalMap.entries()) {
    const [docIdStr, officeIdStr] = key.split(':')
    const docId = Number(docIdStr); const oid = Number(officeIdStr)
    const row = byOffice.get(oid); if (!row) continue
    const doc = docMap.get(docId); if (!doc) continue
    row.received += 1
    const slaDays = doc.docType ? (slaMap.get(doc.docType) ?? null) : null
    if (!slaDays) { row.noSla += 1; continue }
    const due = addWorkDays(new Date(arrivedAt), slaDays)
    const done = doc.status === 'COMPLETED' || doc.status === 'ARCHIVED' || doc.completedAt || doc.archivedAt
    const end = doc.completedAt ? new Date(doc.completedAt) : doc.archivedAt ? new Date(doc.archivedAt) : new Date()
    const late = end.getTime() > due.getTime()
    if (done) { if (late) row.completedLate += 1; else row.completedOnTime += 1 }
    else { if (late) row.pendingOverdue += 1; else row.pendingOnTime += 1 }
  }

  const rows = [...byOffice.values()].sort((a,b)=>a.code.localeCompare(b.code))
  const totals = rows.reduce((acc,r)=>{ acc.received+=r.received; acc.completedOnTime+=r.completedOnTime; acc.completedLate+=r.completedLate; acc.pendingOnTime+=r.pendingOnTime; acc.pendingOverdue+=r.pendingOverdue; acc.noSla+=r.noSla; return acc; }, {received:0,completedOnTime:0,completedLate:0,pendingOnTime:0,pendingOverdue:0,noSla:0})
  res.json({ year, seesAll: viewer.seesAll, officeId, rows, totals, note: 'SLA starts when routed/arrived. Clock excludes weekends and configured holidays. No pause/stop rules applied.' })
})
