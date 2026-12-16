import type { Prisma } from '@prisma/client'

/**
 * Generates the next tracking number for a given year, e.g. OSDS-2026-000042.
 * The counter row is incremented inside the caller's transaction so two
 * simultaneous inserts cannot produce the same number.
 */
export async function nextTrackingNo(
  tx: Prisma.TransactionClient,
  date: Date = new Date()
): Promise<string> {
  const year = date.getFullYear()
  const name = `doc-${year}`

  await tx.counter.upsert({
    where: { name },
    create: { name, value: 1 },
    update: { value: { increment: 1 } },
  })

  const counter = await tx.counter.findUniqueOrThrow({ where: { name } })
  return `OSDS-${year}-${String(counter.value).padStart(6, '0')}`
}
