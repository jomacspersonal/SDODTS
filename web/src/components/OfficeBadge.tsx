import type { Office } from '../lib/types'

export default function OfficeBadge({ office }: { office: Office | null }) {
  if (!office) return <span className="text-slate-400">—</span>

  return (
    <span
      className="inline-flex items-center rounded-md px-2 py-1 text-xs font-semibold text-white"
      style={{ backgroundColor: office.color }}
      title={office.name}
    >
      {office.code}
    </span>
  )
}
