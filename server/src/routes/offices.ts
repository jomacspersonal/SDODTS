import { Router } from 'express'
import { prisma } from '../db.js'
import { requireAuth } from '../auth.js'

export const officesRouter = Router()

officesRouter.use(requireAuth)

officesRouter.get('/', async (_req, res) => {
  const offices = await prisma.office.findMany({
    where: { active: true },
    orderBy: { code: 'asc' },
    select: { id: true, code: true, name: true, kind: true, color: true, parentId: true, routable: true },
  })
  res.json({ offices })
})
