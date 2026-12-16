import { Router } from 'express'
import { prisma } from '../db.js'
import { hashPassword, requireAuth, requireSuperAdmin } from '../auth.js'

export const adminRouter = Router()
adminRouter.use(requireAuth, requireSuperAdmin)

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
  const item = await prisma.documentType.create({
    data: { name, sortOrder: (max._max.sortOrder ?? 0) + 10, active: true },
  })
  res.json({ item })
})

adminRouter.patch('/document-types/:id', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid id' })
    return
  }
  const data: { name?: string; active?: boolean; sortOrder?: number } = {}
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

  try {
    const item = await prisma.documentType.update({ where: { id }, data })
    res.json({ item })
  } catch {
    res.status(404).json({ error: 'Document type not found' })
  }
})

adminRouter.delete('/document-types/:id', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid id' })
    return
  }
  try {
    await prisma.documentType.delete({ where: { id } })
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
  res.json({ office })
})

adminRouter.patch('/offices/:id', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid id' })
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

  try {
    const office = await prisma.office.update({ where: { id }, data, select: officeSelect })
    res.json({ office })
  } catch {
    res.status(404).json({ error: 'Office not found' })
  }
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
    },
    select: userSelect,
  })
  res.json({ user })
})

adminRouter.patch('/users/:id', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Invalid id' })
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

  try {
    const user = await prisma.user.update({ where: { id }, data, select: userSelect })
    res.json({ user })
  } catch {
    res.status(404).json({ error: 'User not found' })
  }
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
  try {
    await prisma.user.update({
      where: { id },
      data: { passwordHash: await hashPassword(password) },
    })
    res.json({ ok: true })
  } catch {
    res.status(404).json({ error: 'User not found' })
  }
})
