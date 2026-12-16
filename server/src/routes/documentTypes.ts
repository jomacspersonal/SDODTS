import { Router } from 'express'
import { prisma } from '../db.js'
import { requireAuth } from '../auth.js'

export const documentTypesRouter = Router()
documentTypesRouter.use(requireAuth)

documentTypesRouter.get('/', async (_req, res) => {
  const items = await prisma.documentType.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true },
  })
  res.json({ items })
})
