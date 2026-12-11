import { PropsWithChildren, ReactNode, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native'
import { appStyles, colors } from '@/constants/app-styles'
import { formatError } from '@/utils/format-error'

export function Card({ children, style }: PropsWithChildren<{ style?: ViewStyle }>) {
  return <View style={[appStyles.card, style]}>{children}</View>
}

type Tone = 'brand' | 'ghost' | 'danger' | 'accent'

export function Btn({
  title,
  onPress,
  tone = 'brand',
  disabled,
  icon,
}: {
  title: string
  onPress: () => void | Promise<void>
  tone?: Tone
  disabled?: boolean
  icon?: ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bg = { brand: colors.brand, ghost: colors.card, danger: colors.danger, accent: colors.accent }[tone]
  const fg = tone === 'ghost' ? colors.brand : '#FFF'
  return (
    <View style={{ gap: 4 }}>
      <Pressable
        accessibilityRole="button"
        disabled={disabled || busy}
        onPress={async () => {
          setError(null)
          setBusy(true)
          try {
            await onPress()
          } catch (e) {
            setError(formatError(e))
          } finally {
            setBusy(false)
          }
        }}
        style={({ pressed }) => ({
          backgroundColor: bg,
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
          borderRadius: 12,
          paddingVertical: 13,
          paddingHorizontal: 16,
          borderWidth: tone === 'ghost' ? 1 : 0,
          borderColor: colors.brand,
          flexDirection: 'row',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 8,
        })}
      >
        {busy ? <ActivityIndicator color={fg} /> : icon}
        <Text style={{ color: fg, fontWeight: '700', fontSize: 15 }}>{title}</Text>
      </Pressable>
      {error ? <Text style={[appStyles.muted, { color: colors.danger }]}>{error}</Text> : null}
    </View>
  )
}

export function Pill({ text, tone = 'brand' }: { text: string; tone?: 'brand' | 'warn' | 'danger' | 'success' }) {
  const map = {
    brand: [colors.brandSoft, colors.brand],
    warn: [colors.warnSoft, colors.warn],
    danger: [colors.dangerSoft, colors.danger],
    success: [colors.successSoft, colors.success],
  } as const
  const [bg, fg] = map[tone]
  return (
    <View style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' }}>
      <Text style={{ color: fg, fontWeight: '700', fontSize: 12 }}>{text}</Text>
    </View>
  )
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: 4, flex: 1 }}>
      <Text style={appStyles.label}>{label}</Text>
      <TextInput placeholderTextColor="#9AA59F" style={appStyles.input} {...props} />
      {hint ? <Text style={appStyles.muted}>{hint}</Text> : null}
    </View>
  )
}

export function Notice({ tone, children }: PropsWithChildren<{ tone: 'warn' | 'danger' | 'success' | 'brand' }>) {
  const map = {
    brand: [colors.brandSoft, colors.brand],
    warn: [colors.warnSoft, colors.warn],
    danger: [colors.dangerSoft, colors.danger],
    success: [colors.successSoft, colors.success],
  } as const
  const [bg, fg] = map[tone]
  return (
    <View style={{ backgroundColor: bg, borderRadius: 12, padding: 12 }}>
      <Text style={{ color: fg, fontSize: 14, lineHeight: 20 }}>{children}</Text>
    </View>
  )
}

/** CoinGecko attribution, required wherever CoinGecko data is shown. */
export function CoinGeckoAttribution() {
  return (
    <Text
      onPress={() => Linking.openURL('https://www.coingecko.com/en/api')}
      style={[appStyles.muted, { textDecorationLine: 'underline' }]}
    >
      Datos de precios por CoinGecko
    </Text>
  )
}

export function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={appStyles.muted}>{label}</Text>
      <Text style={{ fontSize: 20, fontWeight: '800', color: colors.ink }}>{value}</Text>
      {sub ? <Text style={appStyles.muted}>{sub}</Text> : null}
    </View>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: on ? colors.brand : colors.line,
              backgroundColor: on ? colors.brand : colors.card,
            }}
          >
            <Text style={{ color: on ? '#FFF' : colors.ink, fontWeight: '600' }}>{o.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}
