import { STATUS_LABELS, STATUS_STYLES } from '../lib/constants'
import type { DocStatus } from '../lib/types'

export default function StatusBadge({ status }: { status: DocStatus }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  )
}
