import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from '../lib/api'
import type { SessionUser } from '../lib/types'

type AuthValue = {
  user: SessionUser | null
  loading: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()

  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        const res = await api<{ user: SessionUser }>('/auth/me')
        return res.user
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null
        throw error
      }
    },
    retry: false,
    staleTime: 5 * 60 * 1000,
  })

  const value = useMemo<AuthValue>(
    () => ({
      user: me.data ?? null,
      loading: me.isLoading,
      login: async (username, password) => {
        const res = await api<{ user: SessionUser }>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        })
        queryClient.setQueryData(['me'], res.user)
      },
      logout: async () => {
        await api('/auth/logout', { method: 'POST' })
        queryClient.setQueryData(['me'], null)
      },
    }),
    [me.data, me.isLoading, queryClient]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
