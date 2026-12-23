import { Router } from 'express'
import { prisma } from '../db.js'
import { hashPassword, requireAuth, requireSuperAdmin } from '../auth.js'
import { writeAuditLog } from '../audit.js'

export const adminRouter = Router()
adminRouter.use(requireAuth)

async function canManageHolidays(req: any): Promise<boolean> {
  const role = req.user?.role
  if (role === 'SUPER_ADMIN' || role === 'ADMIN') return true
  const officeId = req.user?.officeId
  if (!officeId) return false
  const office = await prisma.office.findUnique({ where: { id: officeId }, select: { code: true } })
  return office?.code === 'AOV'
}

// All admin endpoints remain SUPER_ADMIN/ADMIN only, except holidays (AOV allowed).
adminRouter.use((req, res, next) => {
  if (req.path === '/holidays' || req.path.startsWith('/holidays/')) return next()
  return requireSuperAdmin(req, res, next)
})

const userSelect = {
  id: true,
  username: true,
  fullName: true,
  role: true,
  officeId: true,
  active: true,
  createdAt: true,
  office: { select: { id: true, code: true, name: true, kind: true, color: true } },
} as const

const officeSelect = {
  id: true,
  code: true,
  name: true,
  kind: true,
  color: true,
  parentId: true,
  active: true,
  routable: true,
  createdAt: true,
} as const

function asString(value: unknown): string {
  return String(value ?? '').trim()
}

function parseId(raw: string): number | null {
  const id = Number(raw)
  return Number.isInteger(id) && id > 0 ? id : null
}

// ---- Document types ----

adminRouter.get('/document-types', async (_req, res) => {
  const items = await prisma.documentType.findMany({
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  })
  res.json({ items })
})

adminRouter.post('/document-types', async (req, res) => {
  const name = asString(req.body?.name)
  if (!name) {
    res.status(400).json({ error: 'Document type name is required' })
    return
  }
  const exists = await prisma.documentType.findUnique({ where: { name } })
  if (exists) {
    res.status(409).json({ error: 'Document type already exists' })
    return
  }
  const max = await prisma.documentType.aggregate({ _max: { sortOrder: true } })
  const slaDaysRaw = req.body?.slaDays
  const slaDays = slaDaysRaw === '' || slaDaysRaw === null || slaDaysRaw === undefined ? null : Number(slaDaysRaw)
  if (slaDays !== null && (!Number.isInteger(slaDays) || slaDays < 1 || slaDays > 365)) {
    res.status(400).json({ error: 'SLA days must be a whole number from 1 to 365' })
    return
  }
  const item = await prisma.documentType.create({
    data: { name, sortOrder: (max._max.sortOrder ?? 0) + 10, active: true, slaDays },
  })
  await writeAuditLog(prisma, req, { action: 'DOCUMENT_TYPE_CREATED', entityType: 'document_type', entityId: item.id, details: { name: item.name, slaDays: item.slaDays } })
  res.json({ item })
})

adminRouter.patch('/document-types/:id', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid id' })
    return
  }
  const before = await prisma.documentType.findUnique({ where: { id } })
  if (!before) {
    res.status(404).json({ error: 'Document type not found' })
    return
  }
  const data: { name?: string; active?: boolean; sortOrder?: number; slaDays?: number | null } = {}
  if (req.body?.name !== undefined) {
    const name = asString(req.body.name)
    if (!name) {
      res.status(400).json({ error: 'Document type name is required' })
      return
    }
    data.name = name
  }
  if (req.body?.active !== undefined) data.active = Boolean(req.body.active)
  if (req.body?.sortOrder !== undefined) data.sortOrder = Number(req.body.sortOrder) || 0
  if (req.body?.slaDays !== undefined) {
    const raw = req.body.slaDays
    const slaDays = raw === '' || raw === null ? null : Number(raw)
    if (slaDays !== null && (!Number.isInteger(slaDays) || slaDays < 1 || slaDays > 365)) {
      res.status(400).json({ error: 'SLA days must be a whole number from 1 to 365' })
      return
    }
    data.slaDays = slaDays
  }

  const item = await prisma.documentType.update({ where: { id }, data })
  await writeAuditLog(prisma, req, { action: 'DOCUMENT_TYPE_UPDATED', entityType: 'document_type', entityId: item.id, details: { before, after: item } })
  res.json({ item })
})

adminRouter.delete('/document-types/:id', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid id' })
    return
  }
  try {
    const before = await prisma.documentType.findUnique({ where: { id } })
    await prisma.documentType.delete({ where: { id } })
    await writeAuditLog(prisma, req, { action: 'DOCUMENT_TYPE_DELETED', entityType: 'document_type', entityId: id, details: { before } })
    res.json({ ok: true })
  } catch {
    res.status(404).json({ error: 'Document type not found' })
  }
})

// ---- Offices ----

adminRouter.get('/offices', async (_req, res) => {
  const offices = await prisma.office.findMany({
    select: officeSelect,
    orderBy: [{ kind: 'asc' }, { code: 'asc' }],
  })
  res.json({ offices })
})

adminRouter.post('/offices', async (req, res) => {
  const code = asString(req.body?.code).toUpperCase()
  const name = asString(req.body?.name)
  const kind = req.body?.kind === 'SCHOOL' ? 'SCHOOL' : 'DIVISION_OFFICE'
  const color = asString(req.body?.color) || '#64748b'
  const parentId = req.body?.parentId ? Number(req.body.parentId) : null
  const routable = req.body?.routable !== undefined ? Boolean(req.body.routable) : true
  const active = req.body?.active !== undefined ? Boolean(req.body.active) : true

  if (!code || !name) {
    res.status(400).json({ error: 'Office code and name are required' })
    return
  }

  const exists = await prisma.office.findUnique({ where: { code } })
  if (exists) {
    res.status(409).json({ error: 'Office code already exists' })
    return
  }

  const office = await prisma.office.create({
    data: { code, name, kind, color, parentId, routable, active },
    select: officeSelect,
  })
  await writeAuditLog(prisma, req, { action: 'OFFICE_CREATED', entityType: 'office', entityId: office.id, details: { office } })
  res.json({ office })
})

adminRouter.patch('/offices/:id', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid id' })
    return
  }
  const before = await prisma.office.findUnique({ where: { id }, select: officeSelect })
  if (!before) {
    res.status(404).json({ error: 'Office not found' })
    return
  }
  const data: Record<string, unknown> = {}
  if (req.body?.code !== undefined) data.code = asString(req.body.code).toUpperCase()
  if (req.body?.name !== undefined) data.name = asString(req.body.name)
  if (req.body?.kind !== undefined) data.kind = req.body.kind === 'SCHOOL' ? 'SCHOOL' : 'DIVISION_OFFICE'
  if (req.body?.color !== undefined) data.color = asString(req.body.color) || '#64748b'
  if (req.body?.parentId !== undefined) data.parentId = req.body.parentId ? Number(req.body.parentId) : null
  if (req.body?.routable !== undefined) data.routable = Boolean(req.body.routable)
  if (req.body?.active !== undefined) data.active = Boolean(req.body.active)

  if (data.code === '' || data.name === '') {
    res.status(400).json({ error: 'Office code and name are required' })
    return
  }

  const office = await prisma.office.update({ where: { id }, data, select: officeSelect })
  await writeAuditLog(prisma, req, { action: 'OFFICE_UPDATED', entityType: 'office', entityId: office.id, details: { before, after: office } })
  res.json({ office })
})

// ---- Users ----

adminRouter.get('/users', async (_req, res) => {
  const users = await prisma.user.findMany({
    select: userSelect,
    orderBy: [{ role: 'asc' }, { fullName: 'asc' }],
  })
  res.json({ users })
})

adminRouter.post('/users', async (req, res) => {
  const username = asString(req.body?.username).toLowerCase()
  const fullName = asString(req.body?.fullName)
  const password = String(req.body?.password ?? '')
  const role = asString(req.body?.role).toUpperCase() || 'STAFF'
  const officeId = req.body?.officeId ? Number(req.body.officeId) : null
  const active = req.body?.active !== undefined ? Boolean(req.body.active) : true

  if (!username || !fullName || !password) {
    res.status(400).json({ error: 'Username, full name, and password are required' })
    return
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters' })
    return
  }
  if (!['STAFF', 'ADMIN', 'SUPER_ADMIN'].includes(role)) {
    res.status(400).json({ error: 'Invalid role' })
    return
  }

  const exists = await prisma.user.findUnique({ where: { username } })
  if (exists) {
    res.status(409).json({ error: 'Username already exists' })
    return
  }

  const user = await prisma.user.create({
    data: {
      username,
      fullName,
      passwordHash: await hashPassword(password),
      role,
      officeId,
      active,
      mustChangePassword: true,
    },
    select: userSelect,
  })
  await writeAuditLog(prisma, req, { action: 'USER_CREATED', entityType: 'user', entityId: user.id, details: { username: user.username, fullName: user.fullName, role: user.role, officeId: user.officeId, active: user.active } })
  res.json({ user })
})

adminRouter.patch('/users/:id', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid id' })
    return
  }
  const before = await prisma.user.findUnique({ where: { id }, select: userSelect })
  if (!before) {
    res.status(404).json({ error: 'User not found' })
    return
  }
  const data: Record<string, unknown> = {}
  if (req.body?.username !== undefined) data.username = asString(req.body.username).toLowerCase()
  if (req.body?.fullName !== undefined) data.fullName = asString(req.body.fullName)
  if (req.body?.role !== undefined) {
    const role = asString(req.body.role).toUpperCase()
    if (!['STAFF', 'ADMIN', 'SUPER_ADMIN'].includes(role)) {
      res.status(400).json({ error: 'Invalid role' })
      return
    }
    data.role = role
  }
  if (req.body?.officeId !== undefined) data.officeId = req.body.officeId ? Number(req.body.officeId) : null
  if (req.body?.active !== undefined) data.active = Boolean(req.body.active)
  if (data.username === '' || data.fullName === '') {
    res.status(400).json({ error: 'Username and full name are required' })
    return
  }

  const user = await prisma.user.update({ where: { id }, data, select: userSelect })
  await writeAuditLog(prisma, req, { action: 'USER_UPDATED', entityType: 'user', entityId: user.id, details: { before, after: user } })
  res.json({ user })
})

adminRouter.post('/users/:id/reset-password', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid id' })
    return
  }
  const password = String(req.body?.password ?? '')
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters' })
    return
  }
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, username: true } })
  if (!user) {
    res.status(404).json({ error: 'User not found' })
    return
  }
  await prisma.user.update({
    where: { id },
    data: { passwordHash: await hashPassword(password), mustChangePassword: true },
  })
  await writeAuditLog(prisma, req, { action: 'USER_PASSWORD_RESET', entityType: 'user', entityId: id, details: { username: user.username } })
  res.json({ ok: true })
})

adminRouter.post('/users/force-password-change-all', async (req, res) => {
  const result = await prisma.user.updateMany({
    where: { active: true, mustChangePassword: false },
    data: { mustChangePassword: true },
  })
  await writeAuditLog(prisma, req, { action: 'USERS_FORCE_PASSWORD_CHANGE_ALL', entityType: 'user', details: { updated: result.count } })
  res.json({ ok: true, updated: result.count })
})


// ---- Holidays (for ARTA working-day SLA) ----

adminRouter.get('/holidays', async (req, res) => {
  if (!(await canManageHolidays(req))) { res.status(403).json({ error: 'Not allowed' }); return }
  const items = await (prisma as any).holiday.findMany({ orderBy: { date: 'asc' } })
  res.json({ items })
})

adminRouter.post('/holidays', async (req, res) => {
  if (!(await canManageHolidays(req))) { res.status(403).json({ error: 'Not allowed' }); return }
  const name = asString(req.body?.name)
  const dateRaw = asString(req.body?.date)
  if (!name || !dateRaw) { res.status(400).json({ error: 'Holiday name and date are required' }); return }
  const date = new Date(dateRaw)
  if (Number.isNaN(date.getTime())) { res.status(400).json({ error: 'Invalid date' }); return }
  const item = await (prisma as any).holiday.create({ data: { name, date } })
  await writeAuditLog(prisma, req, { action: 'HOLIDAY_CREATED', entityType: 'holiday', entityId: item.id, details: { name: item.name, date: item.date } })
  res.json({ item })
})

adminRouter.delete('/holidays/:id', async (req, res) => {
  if (!(await canManageHolidays(req))) { res.status(403).json({ error: 'Not allowed' }); return }
  const id = parseId(req.params.id)
  if (!id) { res.status(400).json({ error: 'Invalid id' }); return }
  const before = await (prisma as any).holiday.findUnique({ where: { id } })
  if (!before) { res.status(404).json({ error: 'Holiday not found' }); return }
  await (prisma as any).holiday.delete({ where: { id } })
  await writeAuditLog(prisma, req, { action: 'HOLIDAY_DELETED', entityType: 'holiday', entityId: id, details: { before } })
  res.json({ ok: true })
})
// ---- Audit logs ----

adminRouter.get('/audit-logs', async (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? '1') || 1)
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? '25') || 25))
  const q = asString(req.query.q)
  const action = asString(req.query.action)
  const entityType = asString(req.query.entityType)

  const where: any = {}
  if (action) where.action = action
  if (entityType) where.entityType = entityType
  if (q) {
    where.OR = [
      { action: { contains: q } },
      { entityType: { contains: q } },
      { actorUsername: { contains: q } },
      { trackingNo: { contains: q } },
    ]
    const n = Number(q)
    if (Number.isInteger(n) && n > 0) {
      where.OR.push({ id: n }, { documentId: n }, { entityId: n }, { actorUserId: n })
    }
  }

  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
    prisma.auditLog.count({ where }),
  ])
  res.json({ items, total, page, pageSize })
})
