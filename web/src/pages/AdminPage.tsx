import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Save, Trash2, KeyRound } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../auth/AuthProvider'
import { useToast } from '../components/ToastProvider'
import type { AuditLogItem, DocumentTypeItem, ManagedUser, Office } from '../lib/types'

type HolidayItem = { id: number; date: string; name: string }

type Tab = 'types' | 'offices' | 'users' | 'holidays' | 'audit'
const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'types', label: 'Document types' },
  { key: 'offices', label: 'Offices / routing' },
  { key: 'users', label: 'User logins' },
  { key: 'holidays', label: 'Holidays' },
  { key: 'audit', label: 'Audit log' },
]

const input =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100'
const btn = 'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:opacity-60'
const btnPrimary = `${btn} bg-sky-700 text-white hover:bg-sky-800`
const btnGhost = `${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-100`

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  )
}

function DocumentTypesAdmin() {
  const qc = useQueryClient()
  const { showToast } = useToast()
  const [name, setName] = useState('')
  const [slaDays, setSlaDays] = useState('')
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'document-types'],
    queryFn: () => api<{ items: DocumentTypeItem[] }>('/admin/document-types'),
  })
  const create = useMutation({
    mutationFn: () => api('/admin/document-types', { method: 'POST', body: JSON.stringify({ name, slaDays: slaDays === '' ? null : Number(slaDays) }) }),
    onSuccess: () => { setName(''); setSlaDays(''); qc.invalidateQueries({ queryKey: ['admin', 'document-types'] }); qc.invalidateQueries({ queryKey: ['document-types'] }); showToast('Document type added.') },
  })
  const save = useMutation({
    mutationFn: (item: DocumentTypeItem) => api(`/admin/document-types/${item.id}`, { method: 'PATCH', body: JSON.stringify({ name: item.name, active: item.active, slaDays: item.slaDays ?? null }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'document-types'] }); qc.invalidateQueries({ queryKey: ['document-types'] }); showToast('Document type saved.') },
  })
  const remove = useMutation({
    mutationFn: (id: number) => api(`/admin/document-types/${id}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'document-types'] }); qc.invalidateQueries({ queryKey: ['document-types'] }); showToast('Document type removed.') },
  })

  const items = data?.items ?? []
  return (
    <Section title="Document types">
      <form className="mb-4 flex flex-wrap gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); if (name.trim()) create.mutate() }}>
        <input className={`${input} min-w-56 flex-1`} placeholder="New document type name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className={`${input} w-36`} type="number" min={1} max={365} placeholder="SLA days" value={slaDays} onChange={(e) => setSlaDays(e.target.value)} />
        <button className={btnPrimary} type="submit" disabled={create.isPending}><Plus size={16} /> Add</button>
      </form>
      <p className="mb-3 text-xs text-slate-500">SLA days are working days (Mon-Fri, excluding configured holidays) used for ARTA monitoring.</p>
      {isLoading ? <p className="text-sm text-slate-500">Loading…</p> : (
        <div className="space-y-2">
          {items.map((item) => (
            <TypeRow key={item.id} item={item} onSave={(v) => save.mutate(v)} onDelete={() => remove.mutate(item.id)} />
          ))}
          {items.length === 0 && <p className="text-sm text-slate-500">No document types yet.</p>}
        </div>
      )}
    </Section>
  )
}

function TypeRow({ item, onSave, onDelete }: { item: DocumentTypeItem; onSave: (v: DocumentTypeItem) => void; onDelete: () => void }) {
  const [name, setName] = useState(item.name)
  const [active, setActive] = useState(item.active !== false)
  const [slaDays, setSlaDays] = useState(item.slaDays == null ? '' : String(item.slaDays))
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2">
      <input className={`${input} min-w-56 flex-1`} value={name} onChange={(e) => setName(e.target.value)} />
      <input className={`${input} w-28`} type="number" min={1} max={365} placeholder="SLA days" value={slaDays} onChange={(e) => setSlaDays(e.target.value)} />
      <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active</label>
      <button className={btnGhost} onClick={() => onSave({ ...item, name, active, slaDays: slaDays === '' ? null : Number(slaDays) })}><Save size={15} /> Save</button>
      <button className={`${btn} border border-red-200 bg-white text-red-700 hover:bg-red-50`} onClick={onDelete}><Trash2 size={15} /></button>
    </div>
  )
}

type OfficeForm = { code: string; name: string; kind: 'DIVISION_OFFICE' | 'SCHOOL'; color: string; routable: boolean; active: boolean }
const emptyOffice: OfficeForm = { code: '', name: '', kind: 'DIVISION_OFFICE', color: '#64748b', routable: true, active: true }

function OfficesAdmin() {
  const qc = useQueryClient()
  const { showToast } = useToast()
  const [form, setForm] = useState<OfficeForm>(emptyOffice)
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'offices'],
    queryFn: () => api<{ offices: Array<Office & { active: boolean; routable: boolean }> }>('/admin/offices'),
  })
  const create = useMutation({
    mutationFn: () => api('/admin/offices', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => { setForm(emptyOffice); qc.invalidateQueries({ queryKey: ['admin', 'offices'] }); qc.invalidateQueries({ queryKey: ['offices'] }); showToast('Office added.') },
  })
  const save = useMutation({
    mutationFn: (o: Office & { active: boolean; routable: boolean }) => api(`/admin/offices/${o.id}`, { method: 'PATCH', body: JSON.stringify(o) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'offices'] }); qc.invalidateQueries({ queryKey: ['offices'] }); showToast('Office saved.') },
  })
  const offices = data?.offices ?? []
  return (
    <Section title="Offices / routing destinations">
      <p className="mb-4 text-sm text-slate-500">Add or edit offices. Turn off <span className="font-medium">Routable</span> to hide an office from routing choices. Turn off <span className="font-medium">Active</span> to hide it from normal lists.</p>
      <form className="mb-4 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-6" onSubmit={(e: FormEvent) => { e.preventDefault(); create.mutate() }}>
        <input className={input} placeholder="Code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        <input className={`${input} sm:col-span-2`} placeholder="Office name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <select className={input} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as OfficeForm['kind'] })}>
          <option value="DIVISION_OFFICE">Division office</option>
          <option value="SCHOOL">School</option>
        </select>
        <input className={input} type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
        <button className={btnPrimary} type="submit" disabled={create.isPending}><Plus size={16} /> Add office</button>
      </form>
      {isLoading ? <p className="text-sm text-slate-500">Loading…</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-2">Code</th><th className="py-2 pr-2">Name</th><th className="py-2 pr-2">Kind</th><th className="py-2 pr-2">Color</th><th className="py-2 pr-2">Routable</th><th className="py-2 pr-2">Active</th><th className="py-2"></th></tr></thead>
            <tbody>
              {offices.map((o) => <OfficeRow key={o.id} office={o} onSave={(v) => save.mutate(v)} />)}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  )
}

function OfficeRow({ office, onSave }: { office: Office & { active: boolean; routable: boolean }; onSave: (v: Office & { active: boolean; routable: boolean }) => void }) {
  const [draft, setDraft] = useState(office)
  return (
    <tr className="border-b border-slate-100 align-middle">
      <td className="py-2 pr-2"><input className={input} value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} /></td>
      <td className="py-2 pr-2"><input className={input} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></td>
      <td className="py-2 pr-2"><select className={input} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as Office['kind'] })}><option value="DIVISION_OFFICE">Division office</option><option value="SCHOOL">School</option></select></td>
      <td className="py-2 pr-2"><input className={input} type="color" value={draft.color} onChange={(e) => setDraft({ ...draft, color: e.target.value })} /></td>
      <td className="py-2 pr-2 text-center"><input type="checkbox" checked={draft.routable} onChange={(e) => setDraft({ ...draft, routable: e.target.checked })} /></td>
      <td className="py-2 pr-2 text-center"><input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} /></td>
      <td className="py-2"><button className={btnGhost} onClick={() => onSave(draft)}><Save size={15} /> Save</button></td>
    </tr>
  )
}

type UserForm = { username: string; fullName: string; password: string; role: string; officeId: string; active: boolean }
const emptyUser: UserForm = { username: '', fullName: '', password: '', role: 'STAFF', officeId: '', active: true }

function UsersAdmin() {
  const qc = useQueryClient()
  const { showToast } = useToast()
  const [form, setForm] = useState<UserForm>(emptyUser)
  const { data, isLoading } = useQuery({ queryKey: ['admin', 'users'], queryFn: () => api<{ users: ManagedUser[] }>('/admin/users') })
  const forceAll = useMutation({
    mutationFn: () => api<{ ok: boolean; updated: number }>('/admin/users/force-password-change-all', { method: 'POST' }),
    onSuccess: (res) => { qc.invalidateQueries({ queryKey: ['admin', 'users'] }); showToast(`Forced password change for ${res.updated} account(s).`) },
  })
  const { data: officesData } = useQuery({ queryKey: ['admin', 'offices'], queryFn: () => api<{ offices: Array<Office & { active: boolean }> }>('/admin/offices') })
  const offices = officesData?.offices ?? []
  const create = useMutation({
    mutationFn: () => api('/admin/users', { method: 'POST', body: JSON.stringify({ ...form, officeId: form.officeId ? Number(form.officeId) : null }) }),
    onSuccess: () => { setForm(emptyUser); qc.invalidateQueries({ queryKey: ['admin', 'users'] }); showToast('User created.') },
  })
  const save = useMutation({
    mutationFn: (u: ManagedUser) => api(`/admin/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ username: u.username, fullName: u.fullName, role: u.role, officeId: u.officeId, active: u.active }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'users'] }); showToast('User saved.') },
  })
  const reset = useMutation({
    mutationFn: ({ id, password }: { id: number; password: string }) => api(`/admin/users/${id}/reset-password`, { method: 'POST', body: JSON.stringify({ password }) }),
    onSuccess: () => showToast('Password reset.'),
  })
  const users = data?.users ?? []
  return (
    <Section title="User logins">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
        <p className="text-xs text-amber-800">Before go-live, force all existing/default accounts to change password on next login.</p>
        <button type="button" className={btnGhost} disabled={forceAll.isPending} onClick={() => { if (confirm('Force password change for all active accounts that have not changed password yet?')) forceAll.mutate() }}><KeyRound size={15} /> Force password change (all)</button>
      </div>
      <form className="mb-4 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-6" onSubmit={(e: FormEvent) => { e.preventDefault(); create.mutate() }}>
        <input className={input} placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
        <input className={`${input} sm:col-span-2`} placeholder="Full name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
        <input className={input} placeholder="Password" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        <select className={input} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
          <option value="STAFF">STAFF</option>
          <option value="ADMIN">ADMIN</option>
          <option value="SUPER_ADMIN">SUPER_ADMIN</option>
        </select>
        <select className={input} value={form.officeId} onChange={(e) => setForm({ ...form, officeId: e.target.value })}>
          <option value="">No office</option>
          {offices.map((o) => <option key={o.id} value={o.id}>{o.code} — {o.name}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Active</label>
        <div className="sm:col-span-5 flex justify-end"><button className={btnPrimary} type="submit" disabled={create.isPending}><Plus size={16} /> Add user</button></div>
      </form>
      {isLoading ? <p className="text-sm text-slate-500">Loading…</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-2">Username</th><th className="py-2 pr-2">Full name</th><th className="py-2 pr-2">Role</th><th className="py-2 pr-2">Office</th><th className="py-2 pr-2">Active</th><th className="py-2 pr-2">New password</th><th className="py-2"></th></tr></thead>
            <tbody>
              {users.map((u) => <UserRow key={u.id} user={u} offices={offices} onSave={(v) => save.mutate(v)} onReset={(id, password) => reset.mutate({ id, password })} />)}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  )
}

function UserRow({ user, offices, onSave, onReset }: { user: ManagedUser; offices: Array<Office & { active: boolean }>; onSave: (u: ManagedUser) => void; onReset: (id: number, password: string) => void }) {
  const [draft, setDraft] = useState(user)
  const [pw, setPw] = useState('')
  return (
    <tr className="border-b border-slate-100 align-middle">
      <td className="py-2 pr-2"><input className={input} value={draft.username} onChange={(e) => setDraft({ ...draft, username: e.target.value })} /></td>
      <td className="py-2 pr-2"><input className={input} value={draft.fullName} onChange={(e) => setDraft({ ...draft, fullName: e.target.value })} /></td>
      <td className="py-2 pr-2"><select className={input} value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value })}><option value="STAFF">STAFF</option><option value="ADMIN">ADMIN</option><option value="SUPER_ADMIN">SUPER_ADMIN</option></select></td>
      <td className="py-2 pr-2"><select className={input} value={draft.officeId ?? ''} onChange={(e) => setDraft({ ...draft, officeId: e.target.value ? Number(e.target.value) : null })}><option value="">No office</option>{offices.map((o) => <option key={o.id} value={o.id}>{o.code}</option>)}</select></td>
      <td className="py-2 pr-2 text-center"><input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} /></td>
      <td className="py-2 pr-2"><input className={input} type="password" placeholder="New password" value={pw} onChange={(e) => setPw(e.target.value)} /></td>
      <td className="py-2"><div className="flex gap-2"><button className={btnGhost} onClick={() => onSave(draft)}><Save size={15} /> Save</button><button className={btnGhost} onClick={() => { if (pw.length < 6) return alert('Password must be at least 6 characters'); onReset(user.id, pw); setPw('') }}><KeyRound size={15} /> Reset</button></div></td>
    </tr>
  )
}



function HolidaysAdmin() {
  const qc = useQueryClient()
  const { showToast } = useToast()
  const { data, isLoading } = useQuery({ queryKey: ['admin','holidays'], queryFn: () => api<{ items: HolidayItem[] }>('/admin/holidays') })
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const create = useMutation({
    mutationFn: () => api('/admin/holidays', { method:'POST', body: JSON.stringify({ name, date }) }),
    onSuccess: () => { setName(''); setDate(''); qc.invalidateQueries({ queryKey: ['admin','holidays'] }); showToast('Holiday added.') },
  })
  const del = useMutation({
    mutationFn: (id:number) => api(`/admin/holidays/${id}`, { method:'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin','holidays'] }); showToast('Holiday removed.') },
  })
  const items = data?.items ?? []
  return (
    <Section title="Holidays (excluded from ARTA working-day SLA)">
      <p className="mb-4 text-sm text-slate-500">Weekends are excluded automatically. Add holidays/non-working days here so SLA due dates skip them.</p>
      <form className="mb-4 flex flex-wrap gap-2" onSubmit={(e: FormEvent)=>{e.preventDefault(); if(name.trim()&&date) create.mutate()}}>
        <input className={`${input} w-44`} type="date" value={date} onChange={(e)=>setDate(e.target.value)} />
        <input className={`${input} min-w-56 flex-1`} placeholder="Holiday name" value={name} onChange={(e)=>setName(e.target.value)} />
        <button className={btnPrimary} type="submit" disabled={create.isPending}><Plus size={16}/> Add</button>
      </form>
      {isLoading ? <p className="text-sm text-slate-500">Loading...</p> : (
        <div className="space-y-2">{items.map(h => (
          <div key={h.id} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-sm">
            <span className="w-32 font-medium text-slate-700">{new Date(h.date).toLocaleDateString()}</span>
            <span className="flex-1 text-slate-600">{h.name}</span>
            <button className={`${btn} border border-red-200 bg-white text-red-700 hover:bg-red-50`} onClick={()=>{ if(confirm('Remove this holiday?')) del.mutate(h.id) }}><Trash2 size={15}/></button>
          </div>
        ))}{items.length===0 && <p className="text-sm text-slate-500">No holidays configured.</p>}</div>
      )}
    </Section>
  )
}
function AuditLogAdmin() {
  const [q, setQ] = useState('')
  const [action, setAction] = useState('')
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'audit-logs', q, action],
    queryFn: () => {
      const params = new URLSearchParams({ page: '1', pageSize: '50' })
      if (q.trim()) params.set('q', q.trim())
      if (action.trim()) params.set('action', action.trim())
      return api<{ items: AuditLogItem[]; total: number }>('/admin/audit-logs?' + params.toString())
    },
  })
  const items = data?.items ?? []
  return (
    <Section title="Audit log (ARTA / accountability)">
      <p className="mb-4 text-sm text-slate-500">Immutable record of key document and admin actions (who, what, when). Use this for accountability and ARTA processing-time review.</p>
      <div className="mb-4 flex flex-wrap gap-2">
        <input className={`${input} max-w-xs`} placeholder="Search user, action, tracking no..." value={q} onChange={(e) => setQ(e.target.value)} />
        <input className={`${input} max-w-xs`} placeholder="Action filter (e.g. DOCUMENT_ROUTED)" value={action} onChange={(e) => setAction(e.target.value)} />
      </div>
      {isLoading ? <p className="text-sm text-slate-500">Loading...</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-2">Time</th><th className="py-2 pr-2">Actor</th><th className="py-2 pr-2">Action</th><th className="py-2 pr-2">Entity</th><th className="py-2 pr-2">Tracking no.</th><th className="py-2 pr-2">Details</th></tr></thead>
            <tbody>
              {items.map((log) => (
                <tr key={log.id} className="border-b border-slate-100 align-top">
                  <td className="py-2 pr-2 whitespace-nowrap text-slate-600">{new Date(log.createdAt).toLocaleString()}</td>
                  <td className="py-2 pr-2 text-slate-700">{log.actorUsername || '-'}{log.actorRole ? <span className="text-slate-400"> ({log.actorRole})</span> : ''}</td>
                  <td className="py-2 pr-2 font-medium text-slate-800">{log.action}</td>
                  <td className="py-2 pr-2 text-slate-600">{log.entityType}{log.entityId ? ` #${log.entityId}` : ''}</td>
                  <td className="py-2 pr-2 text-slate-700">{log.trackingNo || (log.documentId ? `Doc #${log.documentId}` : '-')}</td>
                  <td className="py-2 pr-2 text-xs text-slate-500 max-w-md truncate" title={typeof log.details === 'string' ? log.details : JSON.stringify(log.details ?? '')}>{log.details ? JSON.stringify(log.details) : '-'}</td>
                </tr>
              ))}
              {items.length === 0 && <tr><td colSpan={6} className="py-4 text-sm text-slate-500">No audit logs yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  )
}
export default function AdminPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN'
  const isAov = user?.officeCode === 'AOV'
  const visibleTabs = isAdmin ? TABS : TABS.filter((t) => t.key === 'holidays')
  const [tab, setTab] = useState<Tab>(isAdmin ? 'types' : 'holidays')

  if (!isAdmin && !isAov) {
    return <p className="text-sm text-slate-600">You do not have access to this page.</p>
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">System management</h1>
        <p className="mt-1 text-sm text-slate-500">
          {isAdmin
            ? 'Manage document types, offices/routing destinations, user logins, and holidays.'
            : 'Manage holiday calendar used for ARTA working-day SLA.'}
        </p>
      </div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {visibleTabs.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className={`rounded-lg px-3 py-2 text-sm font-medium ${tab === t.key ? 'bg-sky-800 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-sky-50'}`}>
            {t.label}
          </button>
        ))}
      </div>
      {isAdmin && tab === 'types' && <DocumentTypesAdmin />}
      {isAdmin && tab === 'offices' && <OfficesAdmin />}
      {isAdmin && tab === 'users' && <UsersAdmin />}
      {tab === 'holidays' && <HolidaysAdmin />}
      {isAdmin && tab === 'audit' && <AuditLogAdmin />}
    </div>
  )
}
