import type { Prisma } from '@prisma/client'
import { prisma } from './db.js'
import type { SessionUser } from './auth.js'

export type Viewer = {
  userId: number
  officeId: number | null
  officeCode: string | null
  officeKind: 'DIVISION_OFFICE' | 'SCHOOL' | null
  seesAll: boolean
}

/**
 * Works out what a logged-in user is allowed to see. OSDS and admins see the
 * whole division; every other office and school only sees documents it
 * created, currently holds, or has handled in the past.
 */
export async function getViewer(user: SessionUser): Promise<Viewer> {
  const office = user.officeId
    ? await prisma.office.findUnique({
        where: { id: user.officeId },
        select: { code: true, kind: true },
      })
    : null

  return {
    userId: user.id,
    officeId: user.officeId,
    officeCode: office?.code ?? null,
    officeKind: office?.kind ?? null,
    seesAll: user.role === 'ADMIN' || user.role === 'SUPER_ADMIN' || office?.code === 'OSDS',
  }
}

export function documentScope(viewer: Viewer): Prisma.DocumentWhereInput {
  if (viewer.seesAll) return {}
  if (!viewer.officeId) return { createdById: viewer.userId }

  const officeId = viewer.officeId
  return {
    OR: [
      { currentOfficeId: officeId },
      { createdBy: { officeId } },
      {
        events: {
          some: {
            OR: [{ fromOfficeId: officeId }, { toOfficeId: officeId }],
          },
        },
      },
    ],
  }
}
