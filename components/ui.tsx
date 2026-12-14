import { createContext, PropsWithChildren, ReactNode, useContext, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  ImageSourcePropType,
  Linking,
  Pressable,
  ScrollView,
  ScrollViewProps,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import * as Haptics from 'expo-haptics'
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { appStyles, colors, F, R } from '@/constants/app-styles'
import { formatError } from '@/utils/format-error'
import { t as tr } from '@/shared/i18n'

export type IconName = keyof typeof Ionicons.glyphMap

/** True inside a dark panel, so children pick light text. */
const OnDark = createContext(false)
const useOnDark = () => useContext(OnDark)

/* ---------- 3D illustrations (from the Kept design kit) ---------- */

const ART = {
  cash: require('@/assets/3d/cash.png'),
  coins: require('@/assets/3d/coins-stack.png'),
  shield: require('@/assets/3d/shield-check.png'),
  piggy: require('@/assets/3d/piggy-bank.png'),
  bag: require('@/assets/3d/money-bag.png'),
  lock: require('@/assets/3d/padlock-key.png'),
  clock: require('@/assets/3d/clock.png'),
  calendar: require('@/assets/3d/calendar.png'),
  trophy: require('@/assets/3d/trophy.png'),
} satisfies Record<string, ImageSourcePropType>
export type ArtName = keyof typeof ART

export function Art({ name, size = 96, style }: { name: ArtName; size?: number; style?: ViewStyle }) {
  return <Image source={ART[name]} style={[{ width: size, height: size }, style as object]} resizeMode="contain" />
}

/* ---------- Layout ---------- */

/** Tab screen: large in-page header + scroll area that clears the floating tab bar. */
export function TabScreen({
  title,
  subtitle,
  right,
  children,
  ...rest
}: PropsWithChildren<{ title: string; subtitle?: string; right?: ReactNode } & ScrollViewProps>) {
  const insets = useSafeAreaInsets()
  return (
    <ScrollView
      style={appStyles.screen}
      contentContainerStyle={[appStyles.scrollTabbed, { paddingTop: insets.top + 12 }]}
      keyboardShouldPersistTaps="handled"
      {...rest}
    >
      <View style={[appStyles.between, { marginBottom: 2 }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={appStyles.row}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.sun }} />
            <Text style={{ fontFamily: F.xb, fontSize: 15, color: colors.ink, letterSpacing: -0.4 }}>kasa</Text>
            {subtitle ? <Text style={[appStyles.muted, { fontFamily: F.sb }]} numberOfLines={1}>· {subtitle}</Text> : null}
          </View>
          <Text style={appStyles.title}>{title}</Text>
        </View>
        {right}
      </View>
      {children}
    </ScrollView>
  )
}

/** Stack screen body (header comes from the navigator). */
export function Screen({ children, ...rest }: PropsWithChildren<ScrollViewProps>) {
  return (
    <ScrollView style={appStyles.screen} contentContainerStyle={appStyles.scroll} keyboardShouldPersistTaps="handled" {...rest}>
      {children}
    </ScrollView>
  )
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={[appStyles.between, { marginTop: 6, paddingHorizontal: 2 }]}>
      <Text style={appStyles.h2}>{title}</Text>
      {action ? (
        <Text onPress={onAction} style={{ fontFamily: F.b, fontSize: 13, color: colors.ink2 }}>
          {action}
        </Text>
      ) : null}
    </View>
  )
}

/* ---------- Surfaces ---------- */

export function Card({ children, style, tint }: PropsWithChildren<{ style?: ViewStyle; tint?: string }>) {
  return <View style={[appStyles.card, tint ? { backgroundColor: tint, borderColor: 'transparent' } : null, style]}>{children}</View>
}

type HeroTone = 'night' | 'sun' | 'mint'

/** Signature panel: night gradient with mint and sun glows (or the warm "result" variant). */
export function Hero({
  children,
  tone = 'night',
  art,
  artSize = 104,
  style,
}: PropsWithChildren<{ tone?: HeroTone; art?: ArtName; artSize?: number; style?: ViewStyle }>) {
  const dark = tone === 'night'
  const [box, setBox] = useState({ w: 0, h: 0 })
  return (
    <View
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout
        if (Math.abs(width - box.w) > 0.5 || Math.abs(height - box.h) > 0.5) setBox({ w: width, h: height })
      }}
      style={[{ borderRadius: R.xl, overflow: 'hidden', backgroundColor: dark ? colors.night : colors.sun }, style]}
    >
      <Svg style={StyleSheet.absoluteFill} width={box.w || '100%'} height={box.h || '100%'}>
        <Defs>
          {tone === 'night' ? (
            <>
              <LinearGradient id="base" x1="0" y1="0" x2="0.35" y2="1">
                <Stop offset="0" stopColor="#03160F" />
                <Stop offset="0.55" stopColor="#0A3326" />
                <Stop offset="1" stopColor="#0F4A37" />
              </LinearGradient>
              <RadialGradient id="g1" cx="0.85" cy="1" rx="0.75" ry="0.85" fx="0.85" fy="1">
                <Stop offset="0" stopColor="#6EF2B8" stopOpacity="0.55" />
                <Stop offset="1" stopColor="#6EF2B8" stopOpacity="0" />
              </RadialGradient>
              <RadialGradient id="g2" cx="1" cy="1" rx="0.6" ry="0.7" fx="1" fy="1">
                <Stop offset="0" stopColor="#FF6D04" stopOpacity="0.32" />
                <Stop offset="1" stopColor="#FF6D04" stopOpacity="0" />
              </RadialGradient>
            </>
          ) : tone === 'sun' ? (
            <>
              <LinearGradient id="base" x1="0" y1="0" x2="0.4" y2="1">
                <Stop offset="0" stopColor="#FF9A45" />
                <Stop offset="0.6" stopColor="#FF6D04" />
                <Stop offset="1" stopColor="#E65300" />
              </LinearGradient>
              <RadialGradient id="g1" cx="0.05" cy="0" rx="0.7" ry="0.7" fx="0.05" fy="0">
                <Stop offset="0" stopColor="#FFF0C2" stopOpacity="0.55" />
                <Stop offset="1" stopColor="#FFF0C2" stopOpacity="0" />
              </RadialGradient>
              <RadialGradient id="g2" cx="1" cy="1" rx="0.5" ry="0.5">
                <Stop offset="0" stopColor="#03160F" stopOpacity="0.12" />
                <Stop offset="1" stopColor="#03160F" stopOpacity="0" />
              </RadialGradient>
            </>
          ) : (
            <>
              <LinearGradient id="base" x1="0" y1="0" x2="0.4" y2="1">
                <Stop offset="0" stopColor="#E6FBF1" />
                <Stop offset="0.6" stopColor="#B8F5DA" />
                <Stop offset="1" stopColor="#6EF2B8" />
              </LinearGradient>
              <RadialGradient id="g1" cx="0" cy="0" rx="0.6" ry="0.6">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.7" />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
              </RadialGradient>
              <RadialGradient id="g2" cx="1" cy="1" rx="0.5" ry="0.5">
                <Stop offset="0" stopColor="#0F4A37" stopOpacity="0.15" />
                <Stop offset="1" stopColor="#0F4A37" stopOpacity="0" />
              </RadialGradient>
            </>
          )}
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#base)" />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#g1)" />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#g2)" />
      </Svg>
      {art ? <Art name={art} size={artSize} style={{ position: 'absolute', right: 6, top: 6, transform: [{ rotate: '8deg' }] }} /> : null}
      <OnDark.Provider value={dark}>
        <View style={{ padding: 22, gap: 12 }}>{children}</View>
      </OnDark.Provider>
    </View>
  )
}

/* ---------- Type ---------- */

export function Eyebrow({ children, style }: PropsWithChildren<{ style?: TextStyle }>) {
  const dark = useOnDark()
  return <Text style={[appStyles.eyebrow, dark ? { color: colors.onDarkMuted } : null, style]}>{children}</Text>
}

export function Num({ children, size = 44, style }: PropsWithChildren<{ size?: number; style?: TextStyle }>) {
  const dark = useOnDark()
  return (
    <Text
      adjustsFontSizeToFit
      numberOfLines={1}
      style={[{ fontFamily: F.b, fontSize: size, letterSpacing: -size * 0.045, color: dark ? '#FFFFFF' : colors.ink, lineHeight: size * 1.12 }, style]}
    >
      {children}
    </Text>
  )
}

export function Body({ children, style, muted }: PropsWithChildren<{ style?: TextStyle; muted?: boolean }>) {
  const dark = useOnDark()
  const color = dark ? (muted ? colors.onDarkMuted : colors.onDark) : muted ? colors.ink2 : colors.ink
  return <Text style={[muted ? appStyles.muted : appStyles.text, { color }, style]}>{children}</Text>
}

/* ---------- Controls ---------- */

type Tone = 'primary' | 'ink' | 'ghost' | 'glass' | 'soft' | 'danger' | 'brand' | 'accent'

const BTN: Record<Exclude<Tone, 'brand' | 'accent'>, { bg: string; fg: string; border?: string }> = {
  primary: { bg: colors.sun, fg: colors.sunInk },
  ink: { bg: colors.ink, fg: '#FFFFFF' },
  ghost: { bg: 'transparent', fg: colors.ink, border: 'rgba(6,20,15,0.16)' },
  glass: { bg: colors.glass, fg: colors.onDark, border: colors.glassLine },
  soft: { bg: colors.paper2, fg: colors.ink },
  danger: { bg: colors.badSoft, fg: colors.bad },
}

export function Btn({
  title,
  onPress,
  tone = 'ink',
  disabled,
  icon,
  arrow,
  size = 'md',
  style,
}: {
  title: string
  onPress: () => void | Promise<void>
  tone?: Tone
  disabled?: boolean
  icon?: IconName | ReactNode
  arrow?: boolean
  size?: 'md' | 'sm'
  style?: ViewStyle
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dark = useOnDark()
  const t = tone === 'brand' ? 'ink' : tone === 'accent' ? 'primary' : tone === 'ghost' && dark ? 'glass' : tone
  const c = disabled
    ? dark
      ? { bg: colors.glass, fg: colors.onDarkMuted, border: colors.glassLine }
      : t === 'ghost'
        ? BTN.ghost
        : { bg: colors.paper2, fg: colors.ink3 }
    : BTN[t]
  const sm = size === 'sm'
  return (
    <View style={[{ gap: 6 }, style]}>
      <Pressable
        accessibilityRole="button"
        disabled={disabled || busy}
        onPress={async () => {
          setError(null)
          setBusy(true)
          Haptics.selectionAsync().catch(() => {})
          try {
            await onPress()
          } catch (e) {
            setError(formatError(e))
          } finally {
            setBusy(false)
          }
        }}
        style={({ pressed }) => ({
          backgroundColor: c.bg,
          opacity: disabled && t === 'ghost' ? 0.45 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
          borderRadius: R.pill,
          minHeight: sm ? 40 : 54,
          paddingHorizontal: sm ? 16 : 22,
          borderWidth: c.border ? 1 : 0,
          borderColor: c.border,
          flexDirection: 'row',
          justifyContent: arrow ? 'space-between' : 'center',
          alignItems: 'center',
          gap: 8,
          ...(t === 'primary' && !disabled
            ? { shadowColor: colors.sun, shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6 }
            : null),
        })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
          {busy ? (
            <ActivityIndicator color={c.fg} />
          ) : typeof icon === 'string' ? (
            <Ionicons name={icon as IconName} size={sm ? 16 : 19} color={c.fg} />
          ) : (
            icon
          )}
          <Text numberOfLines={1} style={{ color: c.fg, fontFamily: F.b, fontSize: sm ? 14 : 16, letterSpacing: -0.2, flexShrink: 1 }}>
            {title}
          </Text>
        </View>
        {arrow ? (
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 16,
              backgroundColor: t === 'primary' && !disabled ? 'rgba(26,11,0,0.12)' : 'rgba(255,255,255,0.14)',
              alignItems: 'center',
              justifyContent: 'center',
              marginRight: -8,
            }}
          >
            <Ionicons name="arrow-forward" size={17} color={c.fg} />
          </View>
        ) : null}
      </Pressable>
      {error ? (
        <Text style={[appStyles.muted, { color: dark ? '#FFB4A8' : colors.bad, paddingHorizontal: 6 }]}>{error}</Text>
      ) : null}
    </View>
  )
}

/** Round icon button (steppers, edit, close). */
export function IconBtn({ icon, onPress, tone = 'soft', size = 36 }: { icon: IconName; onPress: () => void; tone?: 'soft' | 'ink' | 'glass'; size?: number }) {
  const bg = { soft: colors.paper2, ink: colors.ink, glass: colors.glass }[tone]
  const fg = tone === 'soft' ? colors.ink : '#FFFFFF'
  return (
    <Pressable
      hitSlop={8}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {})
        onPress()
      }}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ scale: pressed ? 0.92 : 1 }],
      })}
    >
      <Ionicons name={icon} size={size * 0.5} color={fg} />
    </Pressable>
  )
}

type PillTone = 'brand' | 'warn' | 'danger' | 'success' | 'sun' | 'ink'

export function Pill({ text, tone = 'brand', icon }: { text: string; tone?: PillTone; icon?: IconName }) {
  const dark = useOnDark()
  const map: Record<PillTone, [string, string]> = {
    brand: [colors.mintSoft, colors.mintInk],
    warn: [colors.butter, colors.warn],
    danger: [colors.badSoft, colors.bad],
    success: [colors.okSoft, colors.ok],
    sun: [colors.sunSoft, '#B34700'],
    ink: [colors.ink, '#FFFFFF'],
  }
  let [bg, fg] = map[tone]
  if (dark) {
    bg = tone === 'success' || tone === 'brand' ? 'rgba(110,242,184,0.16)' : tone === 'warn' || tone === 'sun' ? 'rgba(255,176,102,0.18)' : tone === 'danger' ? 'rgba(255,120,100,0.2)' : colors.glass
    fg = tone === 'success' || tone === 'brand' ? colors.mint : tone === 'warn' || tone === 'sun' ? '#FFC58F' : tone === 'danger' ? '#FFB4A8' : colors.onDark
  }
  return (
    <View
      style={{
        backgroundColor: bg,
        borderRadius: R.pill,
        paddingHorizontal: 11,
        paddingVertical: 5,
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
      }}
    >
      {icon ? <Ionicons name={icon} size={13} color={fg} /> : null}
      <Text style={{ color: fg, fontFamily: F.b, fontSize: 12 }}>{text}</Text>
    </View>
  )
}

export function Field({ label, hint, style, ...props }: TextInputProps & { label: string; hint?: string }) {
  const [focus, setFocus] = useState(false)
  return (
    <View style={{ gap: 6, flex: 1 }}>
      <Text style={appStyles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.ink3}
        {...props}
        onFocus={(e) => {
          setFocus(true)
          props.onFocus?.(e)
        }}
        onBlur={(e) => {
          setFocus(false)
          props.onBlur?.(e)
        }}
        style={[appStyles.input, focus ? { borderColor: colors.ink, backgroundColor: '#FFFFFF' } : null, style]}
      />
      {hint ? <Text style={appStyles.muted}>{hint}</Text> : null}
    </View>
  )
}

export function Notice({ tone, children, title }: PropsWithChildren<{ tone: 'warn' | 'danger' | 'success' | 'brand'; title?: string }>) {
  const map = {
    brand: [colors.mintSoft, colors.mintInk, 'information-circle'],
    warn: [colors.butter, colors.warn, 'alert-circle'],
    danger: [colors.badSoft, colors.bad, 'warning'],
    success: [colors.okSoft, colors.ok, 'checkmark-circle'],
  } as const
  const [bg, fg, icon] = map[tone]
  return (
    <View style={{ backgroundColor: bg, borderRadius: R.md + 2, padding: 14, flexDirection: 'row', gap: 10 }}>
      <Ionicons name={icon} size={20} color={fg} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 2 }}>
        {title ? <Text style={{ color: fg, fontFamily: F.xb, fontSize: 14 }}>{title}</Text> : null}
        <Text style={{ color: fg, fontSize: 14, lineHeight: 20, fontFamily: F.sb }}>{children}</Text>
      </View>
    </View>
  )
}

/** CoinGecko attribution, required wherever CoinGecko data is shown. */
export function CoinGeckoAttribution() {
  const dark = useOnDark()
  return (
    <Text
      onPress={() => Linking.openURL('https://www.coingecko.com/en/api')}
      style={{ fontFamily: F.sb, fontSize: 12, color: dark ? colors.onDarkMuted : colors.ink2, textDecorationLine: 'underline' }}
    >
      {tr('Datos de precios por CoinGecko', 'Price data by CoinGecko')} ↗
    </Text>
  )
}

export function Stat({ label, value, sub, size = 24 }: { label: string; value: string; sub?: string; size?: number }) {
  const dark = useOnDark()
  return (
    <View style={{ flex: 1, gap: 3 }}>
      <Eyebrow style={{ fontSize: 10 }}>{label}</Eyebrow>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{ fontSize: size, fontFamily: F.b, letterSpacing: -size * 0.04, color: dark ? '#FFFFFF' : colors.ink }}
      >
        {value}
      </Text>
      {sub ? <Text style={[appStyles.muted, dark ? { color: colors.onDarkMuted } : null]}>{sub}</Text> : null}
    </View>
  )
}

/** Glass tile for stats inside a Hero. */
export function GlassTile({ children, style }: PropsWithChildren<{ style?: ViewStyle }>) {
  return (
    <View style={[{ flex: 1, backgroundColor: colors.glass, borderColor: colors.glassLine, borderWidth: 1, borderRadius: R.md + 2, padding: 14 }, style]}>
      {children}
    </View>
  )
}

export function ProgressBar({ value, color }: { value: number; color?: string }) {
  const dark = useOnDark()
  return (
    <View style={{ height: 10, backgroundColor: dark ? 'rgba(234,246,240,0.14)' : colors.paper2, borderRadius: 999, overflow: 'hidden' }}>
      <View
        style={{
          width: `${Math.max(2, Math.min(100, value * 100))}%`,
          height: '100%',
          borderRadius: 999,
          backgroundColor: color ?? (dark ? colors.mint : colors.teal),
        }}
      />
    </View>
  )
}

export function Avatar({ text, bg = colors.mintSoft, size = 40, icon }: { text?: string; bg?: string; size?: number; icon?: IconName }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      {icon ? (
        <Ionicons name={icon} size={size * 0.48} color={colors.ink} />
      ) : (
        <Text style={{ fontFamily: F.xb, fontSize: size * 0.4, color: colors.ink }}>{(text ?? '?').slice(0, 1).toUpperCase()}</Text>
      )}
    </View>
  )
}

/** Generic list row: avatar · title/sub · right. */
export function Row({
  left,
  title,
  sub,
  right,
  onPress,
  last,
}: {
  left?: ReactNode
  title: string
  sub?: string
  right?: ReactNode
  onPress?: () => void
  last?: boolean
}) {
  const body = (
    <View style={[appStyles.row, { paddingVertical: 10, borderBottomWidth: last ? 0 : 1, borderColor: colors.line }]}>
      {left}
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={{ fontFamily: F.b, fontSize: 15, color: colors.ink }} numberOfLines={1}>
          {title}
        </Text>
        {sub ? (
          <Text style={appStyles.muted} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  )
  return onPress ? <Pressable onPress={onPress}>{body}</Pressable> : body
}

export function StepBadge({ n, done }: { n: number; done?: boolean }) {
  return (
    <View
      style={{
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: done ? colors.ok : colors.ink,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {done ? <Ionicons name="checkmark" size={16} color="#FFF" /> : <Text style={{ color: '#FFF', fontFamily: F.xb, fontSize: 13 }}>{n}</Text>}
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
  const track = options.length <= 3
  return (
    <View
      style={
        track
          ? { flexDirection: 'row', backgroundColor: colors.paper2, borderRadius: R.pill, padding: 4, gap: 4 }
          : { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }
      }
    >
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            key={o.value}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {})
              onChange(o.value)
            }}
            style={{
              flex: track ? 1 : undefined,
              alignItems: 'center',
              paddingHorizontal: 14,
              paddingVertical: track ? 10 : 9,
              borderRadius: R.pill,
              borderWidth: track ? 0 : 1,
              borderColor: on ? colors.ink : colors.line,
              backgroundColor: on ? colors.ink : track ? 'transparent' : colors.card,
            }}
          >
            <Text numberOfLines={1} style={{ color: on ? '#FFF' : colors.ink, fontFamily: F.b, fontSize: 14 }}>
              {o.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
