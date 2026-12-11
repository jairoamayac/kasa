import { clusterApiUrl } from '@solana/web3.js'
import { SolanaCluster } from '@wallet-ui/react-native-web3js'

export class AppConfig {
  static name = 'Kasa'
  static uri = 'https://github.com/jairoamayac/kasa'
  /** Kasa API (Cloudflare Worker). Holds the CoinGecko key server-side. */
  static apiUrl = (process.env.EXPO_PUBLIC_KASA_API_URL ?? '').replace(/\/$/, '')
  static networks: SolanaCluster[] = [
    {
      id: 'solana:devnet',
      label: 'Devnet',
      url: process.env.EXPO_PUBLIC_DEVNET_RPC || clusterApiUrl('devnet'),
    },
    {
      id: 'solana:mainnet',
      label: 'Mainnet',
      url: process.env.EXPO_PUBLIC_MAINNET_RPC || clusterApiUrl('mainnet-beta'),
    },
  ]
}

export interface StableMint {
  symbol: 'USDC' | 'USDT'
  mint: string
  decimals: number
}

/** Stablecoin mints per cluster. Devnet USDC is Circle's devnet faucet mint. */
export const STABLES: Record<string, StableMint[]> = {
  'solana:devnet': [{ symbol: 'USDC', mint: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU', decimals: 6 }],
  'solana:mainnet': [
    { symbol: 'USDC', mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6 },
    { symbol: 'USDT', mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', decimals: 6 },
  ],
}

export const SOL_MINT = 'So11111111111111111111111111111111111111112'

export function usdcFor(networkId: string): StableMint {
  return (STABLES[networkId] ?? STABLES['solana:devnet'])[0]
}
