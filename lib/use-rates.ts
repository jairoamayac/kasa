import { useQuery } from '@tanstack/react-query'
import { fetchRates } from '@/lib/api'
import { useKasa } from '@/lib/store'
import { getCountry } from '@/shared/countries'

export function useRates() {
  const { settings } = useKasa()
  const country = getCountry(settings.country)
  const q = useQuery({
    queryKey: ['rates', country.code],
    queryFn: () => fetchRates(country.code),
    refetchInterval: 60_000,
    staleTime: 30_000,
  })
  return { ...q, country, rates: q.data }
}
