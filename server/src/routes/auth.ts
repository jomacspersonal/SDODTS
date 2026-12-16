import { Router } from 'express'
import { prisma } from '../db.js'
import {
  clearSessionCookie,
  requireAuth,
  setSessionCookie,
  signToken,
  verifyPassword,
  type SessionUser,
} from '../auth.js'

export const authRouter = Router()

authRouter.post('/login', async (req, res) => {
  const username = String(req.body?.username ?? '').trim().toLowerCase()
  const password = String(req.body?.password ?? '')

  if (!username || !password) {
    res.status(400).json({ error: 'Username and password are required' })
    return
  }

  const user = await prisma.user.findUnique({ where: { username } })
  if (!user || !user.active) {
    res.status(401).json({ error: 'Invalid username or password' })
    return
  }

  const ok = await verifyPassword(password, user.passwordHash)
  if (!ok) {
    res.status(401).json({ error: 'Invalid username or password' })
    return
  }

  const session: SessionUser = {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    officeId: user.officeId,
  }

  setSessionCookie(res, signToken(session))
  res.json({ user: session })
})

authRouter.post('/logout', (_req, res) => {
  clearSessionCookie(res)
  res.json({ ok: true })
})

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user })
})
