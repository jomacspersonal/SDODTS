import { Router } from 'express'
import { prisma } from '../db.js'
import {
  clearSessionCookie,
  hashPassword,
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

  const user = await prisma.user.findUnique({ where: { username }, include: { office: { select: { code: true } } } })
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
    officeCode: (user as any).office?.code ?? null,
    mustChangePassword: user.mustChangePassword,
  }

  setSessionCookie(res, signToken(session))
  res.json({ user: session })
})

authRouter.post('/logout', (_req, res) => {
  clearSessionCookie(res)
  res.json({ ok: true })
})

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id }, select: { id: true, username: true, fullName: true, role: true, officeId: true, mustChangePassword: true, active: true, office: { select: { code: true } } } })
  if (!user || !user.active) {
    clearSessionCookie(res)
    res.status(401).json({ error: 'Not authenticated' })
    return
  }
  const session: SessionUser = {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    officeId: user.officeId,
    officeCode: (user as any).office?.code ?? null,
    mustChangePassword: user.mustChangePassword,
  }
  res.json({ user: session })
})


authRouter.post('/change-password', requireAuth, async (req, res) => {
  const currentPassword = String(req.body?.currentPassword ?? '')
  const newPassword = String(req.body?.newPassword ?? '')
  if (!currentPassword || !newPassword) {
    res.status(400).json({ error: 'Current password and new password are required' })
    return
  }
  if (newPassword.length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters' })
    return
  }

  const user = await prisma.user.findUnique({ where: { id: req.user!.id }, include: { office: { select: { code: true } } } })
  if (!user || !user.active) {
    res.status(401).json({ error: 'Not authenticated' })
    return
  }
  const ok = await verifyPassword(currentPassword, user.passwordHash)
  if (!ok) {
    res.status(400).json({ error: 'Current password is incorrect' })
    return
  }
  if (currentPassword === newPassword) {
    res.status(400).json({ error: 'New password must be different from the current password' })
    return
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(newPassword), mustChangePassword: false },
  })

  const session: SessionUser = {
    id: updated.id,
    username: updated.username,
    fullName: updated.fullName,
    role: updated.role,
    officeId: updated.officeId,
    officeCode: (user as any).office?.code ?? null,
    mustChangePassword: updated.mustChangePassword,
  }
  setSessionCookie(res, signToken(session))
  res.json({ user: session })
})
