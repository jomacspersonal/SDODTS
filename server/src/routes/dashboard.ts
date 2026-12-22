import { Router } from 'express'
import { prisma } from '../db.js'
import { requireAuth } from '../auth.js'
import { documentScope, getViewer } from '../scope.js'
import type { DocStatus } from '@prisma/client'

const officeSelect = { id: true, code: true, name: true, kind: true, color: true, parentId: true } as const

export const dashboardRouter = Router()
dashboardRouter.use(requireAuth)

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

dashboardRouter.get('/summary', async (req, res) => {
  const viewer = await getViewer(req.user!)
  const scope = documentScope(viewer)
  const officeId = viewer.officeId

  const active = { status: { in: ACTIVE_STATUSES } }
  const terminal = { status: { in: ['COMPLETED', 'ARCHIVED'] as DocStatus[] } }

  // Copies of one multi-destination route share a tracking number, so the
  // Routed count counts distinct documents instead of every destination copy.
  const routedWhere = officeId
    ? {
        AND: [
          scope,
          active,
          { currentOfficeId: { not: officeId } },
          { events: { some: { action: 'ROUTED' as const, fromOfficeId: officeId } } },
        ],
      }
    : null

  const [incoming, current, routed, completed, total, grouped, offices] = await Promise.all([
    officeId
      ? prisma.document.count({
          where: {
            AND: [scope, active, { pendingReceipt: true, currentOfficeId: officeId }],
          },
        })
      : Promise.resolve(0),
    officeId
      ? prisma.document.count({
          where: {
            AND: [scope, active, { pendingReceipt: false, currentOfficeId: officeId }],
          },
        })
      : Promise.resolve(0),
    routedWhere
      ? prisma.document
          .findMany({
            where: routedWhere,
            select: { trackingNo: true },
            distinct: ['trackingNo'],
          })
          .then((rows) => rows.length)
      : Promise.resolve(0),
    prisma.document.count({ where: { AND: [scope, terminal] } }),
    prisma.document.count({ where: scope }),
    prisma.document.groupBy({
      by: ['currentOfficeId'],
      where: { AND: [scope, active] },
      _count: { _all: true },
    }),
    prisma.office.findMany({
      select: { id: true, code: true, name: true, kind: true, color: true, parentId: true },
    }),
  ])

  const officeById = new Map(offices.map((office) => [office.id, office]))

  const perOffice = grouped
    .filter((row) => row.currentOfficeId !== null)
    .map((row) => ({
      office: officeById.get(row.currentOfficeId!)!,
      count: row._count._all,
    }))
    .filter((row) => row.office)
    .sort((a, b) => b.count - a.count)

  res.json({ incoming, current, routed, completed, total, perOffice })
})

dashboardRouter.get('/overdue', async (req, res) => {
  const viewer = await getViewer(req.user!)
  const scope = documentScope(viewer)
  const now = Date.now()

  // Active docs currently sitting at an office (including pending receipt).
  const where = viewer.seesAll
    ? { AND: [scope, { status: { in: ACTIVE_STATUSES } }, { currentOfficeId: { not: null } }] }
    : { AND: [scope, { status: { in: ACTIVE_STATUSES } }, { currentOfficeId: viewer.officeId ?? -1 }] }

  const docs = await prisma.document.findMany({
    where,
    include: {
      currentOffice: { select: officeSelect },
      createdBy: { select: { id: true, fullName: true } },
    },
    orderBy: [{ updatedAt: 'asc' }],
    take: 200,
  })

  const ids = docs.map((d) => d.id)
  const events = ids.length
    ? await prisma.documentEvent.findMany({
        where: { documentId: { in: ids }, action: { in: ['ROUTED', 'CREATED'] } },
        orderBy: { createdAt: 'desc' },
        select: { documentId: true, toOfficeId: true, createdAt: true },
      })
    : []

  const items = docs
    .map((doc) => {
      const match = events.find((e) => e.documentId === doc.id && e.toOfficeId === doc.currentOfficeId)
      const arrivedAt = (match?.createdAt ?? doc.createdAt).toISOString()
      const hours = Math.floor((now - new Date(arrivedAt).getTime()) / (1000 * 60 * 60))
      const level = hours >= 72 ? 'overdue' : hours >= 24 ? 'warning' : null
      return { ...doc, arrivedAt, hoursAtOffice: hours, level }
    })
    .filter((doc) => doc.level !== null)
    .sort((a, b) => b.hoursAtOffice - a.hoursAtOffice)

  const counts = {
    warning: items.filter((i) => i.level === 'warning').length,
    overdue: items.filter((i) => i.level === 'overdue').length,
    incoming: items.filter((i) => i.pendingReceipt).length,
    total: items.length,
  }

  res.json({ items, counts })
})
