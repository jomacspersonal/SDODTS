import type { Prisma } from '@prisma/client'
import type { Request } from 'express'

type Db = Prisma.TransactionClient | typeof import('./db.js').prisma

export async function writeAuditLog(
  db: Db,
  req: Request,
  data: {
    action: string
    entityType: string
    entityId?: number | null
    documentId?: number | null
    trackingNo?: string | null
    details?: unknown
  },
) {
  const user = req.user
  const forwarded = req.headers['x-forwarded-for']
  const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim() || req.ip || null
  try {
    await (db as any).auditLog.create({
      data: {
        actorUserId: user?.id ?? null,
        actorUsername: user?.username ?? null,
        actorRole: user?.role ?? null,
        actorOfficeId: user?.officeId ?? null,
        action: data.action,
        entityType: data.entityType,
        entityId: data.entityId ?? null,
        documentId: data.documentId ?? null,
        trackingNo: data.trackingNo ?? null,
        details: data.details ?? undefined,
        ipAddress: ip,
      },
    })
  } catch (err) {
    // Do not block the main business action if audit logging fails.
    console.error('[audit] failed to write audit log', err)
  }
}
