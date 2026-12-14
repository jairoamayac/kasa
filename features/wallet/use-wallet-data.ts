/**
 * Single source for wallet reads (balances, Jupiter Lend positions, .skr label).
 * Screens used to declare these queries inline with diverging keys and refresh rates
 * (Shotgun Surgery); now a change of key, interval or source happens here only.
 */
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { usdcFor } from '@/constants/app-config'
import { useNetwork } from '@/features/network/use-network'
import { getBalances } from '@/lib/solana'
import { fetchPositions } from '@/lib/earn'
import { reverseSkr } from '@/lib/api'

export const walletKeys = {
  balances: (network: string, owner?: string) => ['balances', network, owner] as const,
  positions: (owner?: string) => ['earn-positions', owner] as const,
  skr: (owner?: string) => ['skr-reverse', owner] as const,
}

export function useWalletBalances() {
  const { account, connection } = useMobileWallet()
  const { selectedNetwork } = useNetwork()
  const owner = account?.publicKey.toBase58()
  const usdc = usdcFor(selectedNetwork.id)
  const query = useQuery({
    queryKey: walletKeys.balances(selectedNetwork.id, owner),
    queryFn: () => getBalances(connection, account!.publicKey),
    enabled: !!owner,
    refetchInterval: 30_000,
  })
  const usdcBalance = query.data?.tokens.find((t) => t.mint === usdc.mint)?.amount ?? 0
  return { ...query, owner, usdc, usdcBalance }
}

/** Jupiter Lend positions; mainnet only (the markets do not exist on devnet). */
export function useEarnPositions() {
  const { account } = useMobileWallet()
  const { selectedNetwork } = useNetwork()
  const owner = account?.publicKey.toBase58()
  const query = useQuery({
    queryKey: walletKeys.positions(owner),
    queryFn: () => fetchPositions(owner!),
    enabled: !!owner && selectedNetwork.id === 'solana:mainnet',
    refetchInterval: 60_000,
  })
  const total = (query.data ?? []).reduce((s, p) => s + p.underlyingUi, 0)
  const byMint = (mint: string) => query.data?.find((p) => p.assetMint === mint)?.underlyingUi ?? 0
  return { ...query, total, byMint }
}

/** Display label for any wallet: its primary .skr name (cached 1 h). Never used to route funds. */
export function useSkrName(address?: string) {
  return useQuery({
    queryKey: walletKeys.skr(address),
    queryFn: () => reverseSkr(address!),
    enabled: !!address,
    staleTime: 60 * 60_000,
    retry: false,
  })
}
