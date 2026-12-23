import { PrismaClient, Prisma, type DocStatus, type EventAction } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

type OfficeSeed = {
  code: string
  name: string
  kind: 'DIVISION_OFFICE' | 'SCHOOL'
  color: string
  parent?: string
  routable?: boolean
}

// OSDS and the units directly under it, plus the sub-units under AOV, CID, and
// SGOD. CID and SGOD themselves are umbrella offices (their secretary handles
// routing) and are not ACTION SLIP destinations; their sub-units are.
const DIVISION_OFFICES: OfficeSeed[] = [
  { code: 'OSDS', name: 'Office of the Schools Division Superintendent', kind: 'DIVISION_OFFICE', color: '#0ea5e9' },

  { code: 'ASDS', name: 'Assistant Schools Division Superintendent', kind: 'DIVISION_OFFICE', color: '#6366f1', parent: 'OSDS' },
  { code: 'LEGAL', name: 'Legal Unit', kind: 'DIVISION_OFFICE', color: '#8b5cf6', parent: 'OSDS' },
  { code: 'ICT', name: 'Information and Communications Technology', kind: 'DIVISION_OFFICE', color: '#06b6d4', parent: 'OSDS' },
  { code: 'AOV', name: 'Administrative & General Services', kind: 'DIVISION_OFFICE', color: '#f59e0b', parent: 'OSDS' },
  { code: 'ACCOUNTING', name: 'Accounting Unit', kind: 'DIVISION_OFFICE', color: '#10b981', parent: 'OSDS' },
  { code: 'BUDGET', name: 'Budget Unit', kind: 'DIVISION_OFFICE', color: '#14b8a6', parent: 'OSDS' },
  { code: 'CID', name: 'Curriculum Implementation Division', kind: 'DIVISION_OFFICE', color: '#ef4444', parent: 'OSDS' },
  { code: 'SGOD', name: 'School Governance and Operations Division', kind: 'DIVISION_OFFICE', color: '#ec4899', parent: 'OSDS' },

  // AOV sub-units are real DTS destinations for normal routing.
  { code: 'PERSONNEL', name: 'Human Resource Management (HR)', kind: 'DIVISION_OFFICE', color: '#f97316', parent: 'AOV' },
  { code: 'SUPPLY', name: 'Property & Supply', kind: 'DIVISION_OFFICE', color: '#0d9488', parent: 'AOV' },
  { code: 'RECORDS', name: 'Records Unit', kind: 'DIVISION_OFFICE', color: '#64748b', parent: 'AOV' },
  { code: 'CASH', name: 'Cash Unit', kind: 'DIVISION_OFFICE', color: '#22c55e', parent: 'AOV' },
  { code: 'PROCUREMENT', name: 'Procurement Unit', kind: 'DIVISION_OFFICE', color: '#84cc16', parent: 'AOV' },
  { code: 'PAYROLL', name: 'Payroll Unit', kind: 'DIVISION_OFFICE', color: '#eab308', parent: 'ACCOUNTING' },

  // CID/SGOD sub-units are not active DTS destinations; action-slip uses attention metadata.
  { code: 'CID-EPS', name: 'Education Program Supervisor (CID)', kind: 'DIVISION_OFFICE', color: '#f43f5e', parent: 'CID', routable: false },
  { code: 'LRMDS', name: 'Learning Resource Management and Development System', kind: 'DIVISION_OFFICE', color: '#f87171', parent: 'CID', routable: false },
  { code: 'ALS', name: 'Alternative Learning System', kind: 'DIVISION_OFFICE', color: '#fb7185', parent: 'CID', routable: false },
  { code: 'PSDS', name: 'Public Schools District Supervisor', kind: 'DIVISION_OFFICE', color: '#fda4af', parent: 'CID', routable: false },

  { code: 'SGOD-EPS', name: 'Education Program Supervisor (SGOD)', kind: 'DIVISION_OFFICE', color: '#db2777', parent: 'SGOD', routable: false },
  { code: 'PLANNING', name: 'Planning & Research', kind: 'DIVISION_OFFICE', color: '#be185d', parent: 'SGOD', routable: false },
  { code: 'ME', name: 'Monitoring & Evaluation', kind: 'DIVISION_OFFICE', color: '#9d174d', parent: 'SGOD', routable: false },
  { code: 'HRD', name: 'Human Resource Development', kind: 'DIVISION_OFFICE', color: '#831843', parent: 'SGOD', routable: false },
  { code: 'SOC_MOB', name: 'Social Mobilization', kind: 'DIVISION_OFFICE', color: '#f472b6', parent: 'SGOD', routable: false },
  { code: 'EDUC_FAC', name: 'Educational Facilities', kind: 'DIVISION_OFFICE', color: '#f9a8d4', parent: 'SGOD', routable: false },
  { code: 'DRRM', name: 'Disaster Risk Reduction and Management', kind: 'DIVISION_OFFICE', color: '#fb923c', parent: 'SGOD', routable: false },
  { code: 'SCHOOL_HEALTH', name: 'School Health and Nutrition', kind: 'DIVISION_OFFICE', color: '#fbbf24', parent: 'SGOD', routable: false },
  { code: 'YOUTH', name: 'Youth Formation', kind: 'DIVISION_OFFICE', color: '#a3e635', parent: 'SGOD', routable: false },
  { code: 'LEARNER_WELLNESS', name: 'Learner Wellness Officer', kind: 'DIVISION_OFFICE', color: '#a855f7', parent: 'SGOD', routable: false },
]

const SCHOOL_NAMES = [
  'General Luna Elementary School',
  'Trinidad Lopez De Gonzaga NHS',
  'Jose B. Puey Sr. ES',
  'Alfredo E. Marañon Sr. ES',
  'Alfredo E. Marañon Sr. ES - (SOF)',
  'Sagay City Farm School',
  'Sagay City Senior High School',
  'Buenaventura Mahilum Integrated School',
  'Buenaventura V. Rodriguez ES',
  'Old Sagay ES',
  'Old Sagay NHS',
  'Pedro R. Katalbas Sr. I ES',
  'Pedro R. Katalbas Sr. II ES',
  'Suyac ES',
  'Bulanon ES',
  'Bulanon Farm School & Bulanon NHS-Onofre Extension',
  'Onofre Dela Paz ES',
  'Talusan ES',
  'Plaridel ES',
  'Raymundo Tupas ES & Raymundo Tupas (SESCO Extn)',
  'Elia T. Canoy-Esperancilla ES',
  'Matabas ES',
  'Molocaboc II ES',
  'Molocaboc Integrated School',
  'Vito ES',
  'Vito NHS',
  'Tuong ES',
  'Cesar Gamboa ES',
  'Ricardo Gamboa ES',
  'Sagay City Eco-Zone Farm School',
  'Raynor Mesa ES',
  'Sir Arthur Cooper ES',
  'Maria Lopez ES',
  'Sagay NHS',
  'Gil Lopez ES',
  'Fabrica ES',
  'Himogaan Baybay IS',
  'Josebio L. Gonzaga Memorial School',
  'Josebio Gonzaga ES - Extension',
  'Eusebio Lopez Memorial IS',
  'Filomeno Pascual ES',
  'Hautea Integrated School',
  'Campo Himogaan ES',
  'Briones-Salcedo ES',
  'Lopez Jaena ES',
  'Jesus Lizares NHS',
  'Uychiat ES',
  'Valeriana G. Añalucas Integrated School',
  'Bato Central ES',
  'Bato NHS',
  'Baviera ES',
  'Pacol ES',
  'Patricio Baviera NHS',
  'Sherman Hill Integrated School',
  'Maquiling ES',
  'Crossing Bago ES',
  'Macamilco ES',
  'Manara Integrated School',
  'Melchor D. Salcedo ES',
  'Campo Bago NHS',
  'Campo Santiago ES',
  'Colonia Divina Integrated Farm School',
  'Laon ES',
  'Romeo V. Agustin ES',
  'Rufino T. Halipa Sr. ES',
  'Sewahon NHS',
  'Serafin V. Aguilar IS',
]

const CODE_STOPWORDS = new Set(['OF', 'AND', 'THE', 'SA', 'NG', 'MGA'])

function makeSchoolCode(name: string, used: Set<string>): string {
  const words = name
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

  const letters = words
    .filter((word) => !CODE_STOPWORDS.has(word.toUpperCase()))
    .map((word) => word[0].toUpperCase())
    .join('')

  const base = (letters || words[0]?.slice(0, 3) || 'SCH').slice(0, 5).toUpperCase()
  let code = base
  let suffix = 2
  while (used.has(code)) {
    code = `${base.slice(0, 4)}${suffix}`
    suffix += 1
  }
  used.add(code)
  return code
}

const SCHOOL_COLORS = [
  '#0ea5e9', '#6366f1', '#8b5cf6', '#ec4899',
  '#f97316', '#14b8a6', '#84cc16', '#eab308',
]

const usedCodes = new Set(DIVISION_OFFICES.map((office) => office.code))
const SCHOOLS: OfficeSeed[] = SCHOOL_NAMES.map((name, index) => ({
  code: makeSchoolCode(name, usedCodes),
  name,
  kind: 'SCHOOL',
  color: SCHOOL_COLORS[index % SCHOOL_COLORS.length],
}))

const ALL_OFFICES: OfficeSeed[] = [...DIVISION_OFFICES, ...SCHOOLS]

const SCHOOL_DEFAULT_PASSWORD = 'school123'

function daysAgo(days: number): Date {
  const date = new Date()
  date.setDate(date.getDate() - days)
  return date
}

async function main() {
  for (const office of ALL_OFFICES) {
    // `parent` is a code, not a column — strip it before the upsert and link
    // parents in a second pass so every parent already exists.
    const { parent: _parent, ...fields } = office
    const data = { ...fields, routable: fields.routable ?? true, active: true }
    await prisma.office.upsert({
      where: { code: office.code },
      update: { name: data.name, kind: data.kind, color: data.color, routable: data.routable, active: data.active },
      create: data,
    })
  }

  for (const office of ALL_OFFICES) {
    if (!office.parent) continue
    const parent = await prisma.office.findUniqueOrThrow({ where: { code: office.parent } })
    await prisma.office.update({
      where: { code: office.code },
      data: { parentId: parent.id },
    })
  }

  // Remove units that are no longer part of the official list. Any user or
  // document still pointing at one is moved to OSDS (users) or left null.
  const allowedCodes = ALL_OFFICES.map((office) => office.code)
  const osdsOffice = await prisma.office.findUniqueOrThrow({ where: { code: 'OSDS' } })
  const staleOffices = await prisma.office.findMany({
    where: { code: { notIn: allowedCodes } },
    select: { id: true },
  })
  if (staleOffices.length > 0) {
    const staleIds = staleOffices.map((office) => office.id)
    await prisma.user.updateMany({
      where: { officeId: { in: staleIds } },
      data: { officeId: osdsOffice.id },
    })
    await prisma.office.deleteMany({ where: { id: { in: staleIds } } })
  }

  const osds = osdsOffice
  const accounting = await prisma.office.findUniqueOrThrow({ where: { code: 'ACCOUNTING' } })
  const budget = await prisma.office.findUniqueOrThrow({ where: { code: 'BUDGET' } })
  const cid = await prisma.office.findUniqueOrThrow({ where: { code: 'CID' } })
  const records = await prisma.office.findUniqueOrThrow({ where: { code: 'RECORDS' } })
  const supply = await prisma.office.findUniqueOrThrow({ where: { code: 'SUPPLY' } })

  const users = [
    { username: 'admin', fullName: 'Division Admin', password: 'admin123', officeId: osds.id, role: 'ADMIN' },
    { username: 'records', fullName: 'Records Officer', password: 'records123', officeId: records.id, role: 'STAFF' },
    { username: 'staff', fullName: 'Office Staff', password: 'staff123', officeId: supply.id, role: 'STAFF' },
  ]

  for (const user of users) {
    const passwordHash = await bcrypt.hash(user.password, 10)
    await prisma.user.upsert({
      where: { username: user.username },
      update: { fullName: user.fullName, officeId: user.officeId, role: user.role },
      create: {
        username: user.username,
        fullName: user.fullName,
        passwordHash,
        officeId: user.officeId,
        role: user.role,
        mustChangePassword: true,
      },
    })
  }

  // One account per division office, named after the office code.
  const officePasswordHash = await bcrypt.hash('office123', 10)
  for (const office of DIVISION_OFFICES) {
    const unit = await prisma.office.findUniqueOrThrow({ where: { code: office.code } })
    const username = office.code.toLowerCase()
    await prisma.user.upsert({
      where: { username },
      update: { fullName: office.name, officeId: unit.id },
      create: {
        username,
        fullName: office.name,
        passwordHash: officePasswordHash,
        officeId: unit.id,
        role: 'STAFF',
        mustChangePassword: true,
      },
    })
  }

  // ICT manages the system — give the ICT office account super admin access.
  await prisma.user.update({
    where: { username: 'ict' },
    data: { role: 'SUPER_ADMIN' },
  })

  // Separate personal super admin login.
  const superHash = await bcrypt.hash('super123', 10)
  await prisma.user.upsert({
    where: { username: 'jomac' },
    update: { fullName: 'Super Admin (JOMAC)', officeId: (await prisma.office.findUnique({ where: { code: 'ICT' } }))?.id ?? null, role: 'SUPER_ADMIN', active: true },
    create: {
      username: 'jomac',
      fullName: 'Super Admin (JOMAC)',
      passwordHash: superHash,
      officeId: (await prisma.office.findUnique({ where: { code: 'ICT' } }))?.id ?? null,
      role: 'SUPER_ADMIN',
      active: true,
      mustChangePassword: true,
    },
  })

  // One shared account per school, named after the school code.
  const schoolPasswordHash = await bcrypt.hash(SCHOOL_DEFAULT_PASSWORD, 10)
  for (const school of SCHOOLS) {
    const schoolOffice = await prisma.office.findUniqueOrThrow({ where: { code: school.code } })
    const username = school.code.toLowerCase()
    await prisma.user.upsert({
      where: { username },
      update: { fullName: school.name, officeId: schoolOffice.id, role: 'STAFF' },
      create: {
        username,
        fullName: school.name,
        passwordHash: schoolPasswordHash,
        officeId: schoolOffice.id,
        role: 'STAFF',
        mustChangePassword: true,
      },
    })
  }

  const adminUser = await prisma.user.findUniqueOrThrow({ where: { username: 'admin' } })
  const recordsUser = await prisma.user.findUniqueOrThrow({ where: { username: 'records' } })

  // Document types (managed by super admin). Seed defaults / apply ARTA SLA presets.
  // slaDays is calendar days for now (working-day/holiday calendar can be added later).
  const DEFAULT_DOC_TYPES: Array<{ name: string; slaDays: number | null }> = [
    { name: 'DIVISION ADVISORY', slaDays: 3 },
    { name: 'COMMUNICATION/REQUEST', slaDays: 3 },
    { name: 'CERTIFICATE', slaDays: 3 },
    { name: 'DIVISION MEMO', slaDays: 3 },
    { name: 'ASSIGNMENT ORDER', slaDays: 3 },
    { name: 'CHECK', slaDays: 7 },
    { name: 'FIDELITY BOND', slaDays: null },
    { name: 'FORM 6', slaDays: 3 },
    { name: 'ICT RELATED', slaDays: null }, // case-dependent
    { name: 'INDORSEMENT', slaDays: 3 },
    { name: 'ITINERARY OF TRAVEL', slaDays: 3 },
    { name: 'L&D', slaDays: null }, // case-dependent
    { name: 'LEGAL MATTERS', slaDays: null }, // case-dependent
    { name: 'MOA', slaDays: 7 },
    { name: 'NOSA', slaDays: 7 },
    { name: 'NOSI', slaDays: 7 },
    { name: 'OFFICE MEMO', slaDays: 3 },
    { name: 'PAYROLL RELATED', slaDays: 7 },
    { name: 'POW', slaDays: null },
    { name: 'PPMP / APP', slaDays: 7 },
    { name: 'PROCUREMENT OF GOODS', slaDays: 7 },
    { name: 'PROPOSAL', slaDays: null },
    { name: 'PROVIDENT LOAN/FUND', slaDays: null },
    { name: 'RCA', slaDays: null },
    { name: 'REALIGNMENT', slaDays: null },
    { name: 'REGIONAL ADVISORY', slaDays: 3 },
    { name: 'REGIONAL MEMO', slaDays: 3 },
    { name: 'REINSTATEMENT', slaDays: 7 },
    { name: 'RETIREMENT / SEPARATION', slaDays: 7 },
    { name: 'SPECIAL ORDER', slaDays: 7 }, // Special Order / COC
    { name: 'TRAVEL ORDER [ABROAD]', slaDays: 7 },
    { name: 'TRAVEL ORDER [LOCAL]', slaDays: 3 },
    { name: 'TRIP TICKET', slaDays: 3 },
    { name: 'VOUCHER', slaDays: 7 },
    { name: 'ADMIN RELATED', slaDays: null },
    { name: 'OTHERS', slaDays: null }, // for assessment
  ]
  for (let i = 0; i < DEFAULT_DOC_TYPES.length; i++) {
    const item = DEFAULT_DOC_TYPES[i]
    await prisma.documentType.upsert({
      where: { name: item.name },
      update: { slaDays: item.slaDays },
      create: { name: item.name, sortOrder: (i + 1) * 10, active: true, slaDays: item.slaDays },
    })
  }

  const existing = await prisma.document.count()
  if (existing > 0) {
    console.log(`Seed complete. ${existing} document(s) already present; samples skipped.`)
    return
  }

  const year = new Date().getFullYear()

  type Sample = {
    trackingNo: string
    docType: string
    subject: string
    content: string | null
    docDate: Date
    value: string | null
    status: DocStatus
    currentOfficeId: number | null
    archivedAt: Date | null
    events: Array<{
      action: EventAction
      status: DocStatus
      fromOfficeId: number | null
      toOfficeId: number | null
      instructions?: string[]
      remarks?: string
    }>
  }

  const samples: Sample[] = [
    {
      trackingNo: `OSDS-${year}-000001`,
      docType: 'COMMUNICATION/REQUEST',
      subject: 'Request for approval of school activity proposal',
      content: 'Request from a school head for approval of the proposed school activity and its budget.',
      docDate: daysAgo(2),
      value: null,
      status: 'RECEIVED',
      currentOfficeId: osds.id,
      archivedAt: null,
      events: [
        { action: 'CREATED', status: 'ON_HAND', fromOfficeId: null, toOfficeId: osds.id, remarks: 'Received at records' },
      ],
    },
    {
      trackingNo: `OSDS-${year}-000002`,
      docType: 'ADMIN RELATED',
      subject: 'Submission of quarterly financial report',
      content: 'Quarterly financial report submitted for review and signature of the accountant.',
      docDate: daysAgo(6),
      value: '125000.00',
      status: 'RECEIVED',
      currentOfficeId: accounting.id,
      archivedAt: null,
      events: [
        { action: 'CREATED', status: 'ON_HAND', fromOfficeId: null, toOfficeId: osds.id, remarks: 'Document recorded' },
        { action: 'ROUTED', status: 'IN_TRANSIT', fromOfficeId: osds.id, toOfficeId: accounting.id, instructions: ['For Initial'], remarks: 'Please review the submitted report.' },
        { action: 'STATUS_CHANGED', status: 'SIGNED', fromOfficeId: accounting.id, toOfficeId: accounting.id, remarks: 'Signed by the accountant.' },
      ],
    },
    {
      trackingNo: `OSDS-${year}-000003`,
      docType: 'DIVISION MEMO',
      subject: 'Memorandum on early registration for school year',
      content: 'Division memorandum directing all schools to conduct early registration.',
      docDate: daysAgo(3),
      value: null,
      status: 'RECEIVED',
      currentOfficeId: cid.id,
      archivedAt: null,
      events: [
        { action: 'CREATED', status: 'ON_HAND', fromOfficeId: null, toOfficeId: osds.id, remarks: 'Document recorded' },
        { action: 'ROUTED', status: 'IN_TRANSIT', fromOfficeId: osds.id, toOfficeId: cid.id, instructions: ['For information dissemination'], remarks: 'Disseminate to all schools.' },
      ],
    },
    {
      trackingNo: `OSDS-${year}-000004`,
      docType: 'PPMP / APP',
      subject: 'Budget utilization request for office supplies',
      content: 'Request for budget utilization covering procurement of office supplies.',
      docDate: daysAgo(20),
      value: '48500.00',
      status: 'ARCHIVED',
      currentOfficeId: budget.id,
      archivedAt: daysAgo(1),
      events: [
        { action: 'CREATED', status: 'ON_HAND', fromOfficeId: null, toOfficeId: osds.id, remarks: 'Document recorded' },
        { action: 'ROUTED', status: 'IN_TRANSIT', fromOfficeId: osds.id, toOfficeId: budget.id, instructions: ['For Appropriate Action'], remarks: 'Check available funds.' },
        { action: 'ARCHIVED', status: 'ARCHIVED', fromOfficeId: budget.id, toOfficeId: null, remarks: 'Document archived' },
      ],
    },
  ]

  for (const sample of samples) {
    const document = await prisma.document.create({
      data: {
        trackingNo: sample.trackingNo,
        docType: sample.docType,
        subject: sample.subject,
        content: sample.content,
        docDate: sample.docDate,
        value: sample.value === null ? null : new Prisma.Decimal(sample.value),
        status: sample.status,
        currentOfficeId: sample.currentOfficeId,
        archivedAt: sample.archivedAt,
        createdById: recordsUser.id,
      },
    })

    let order = 1
    for (const event of sample.events) {
      const actedById = event.action === 'ARCHIVED' ? adminUser.id : recordsUser.id
      const createdAt = new Date(sample.docDate)
      createdAt.setMinutes(createdAt.getMinutes() + order * 30)
      await prisma.documentEvent.create({
        data: {
          documentId: document.id,
          fromOfficeId: event.fromOfficeId,
          toOfficeId: event.toOfficeId,
          action: event.action,
          status: event.status,
          instructions: event.instructions ?? [],
          remarks: event.remarks ?? null,
          actedById,
          createdAt,
        },
      })
      order += 1
    }
  }

  const counterName = `doc-${year}`
  await prisma.counter.upsert({
    where: { name: counterName },
    create: { name: counterName, value: samples.length },
    update: { value: samples.length },
  })

  console.log(
    `Seed complete: ${DIVISION_OFFICES.length} offices, ${SCHOOLS.length} schools, ` +
      `one account per office and school, ${samples.length} sample documents.`
  )
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
