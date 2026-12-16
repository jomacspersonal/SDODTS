import express from 'express'
import cookieParser from 'cookie-parser'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { env } from './env.js'
import { authRouter } from './routes/auth.js'
import { officesRouter } from './routes/offices.js'
import { documentsRouter } from './routes/documents.js'
import { dashboardRouter } from './routes/dashboard.js'
import { reportsRouter } from './routes/reports.js'
import { adminRouter } from './routes/admin.js'
import { documentTypesRouter } from './routes/documentTypes.js'

const app = express()

app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())

app.get('/api/health', (_req, res) => {
  res.json({ ok: true })
})

app.use('/api/auth', authRouter)
app.use('/api/offices', officesRouter)
app.use('/api/documents', documentsRouter)
app.use('/api/dashboard', dashboardRouter)
app.use('/api/reports', reportsRouter)
app.use('/api/admin', adminRouter)
app.use('/api/document-types', documentTypesRouter)

// In production this single process also serves the built React app.
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webDist = path.resolve(__dirname, '../../web/dist')
const indexHtml = path.join(webDist, 'index.html')
const hasBuild = fs.existsSync(indexHtml)

if (fs.existsSync(webDist)) {
  app.use(express.static(webDist))
}

app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api') && hasBuild) {
    res.sendFile(indexHtml)
    return
  }
  next()
})

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' })
})

app.use(
  (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err)
    if (res.headersSent) return
    res.status(500).json({ error: 'Something went wrong' })
  }
)

app.listen(env.port, '0.0.0.0', () => {
  console.log(`SDO Sagay DTS API listening on http://0.0.0.0:${env.port}`)
})
