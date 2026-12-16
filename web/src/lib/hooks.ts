import { useQuery } from '@tanstack/react-query'
import { api } from './api'
import type { Office } from './types'

export function useOffices() {
  return useQuery({
    queryKey: ['offices'],
    queryFn: async () => (await api<{ offices: Office[] }>('/offices')).offices,
    staleTime: 10 * 60 * 1000,
  })
}
