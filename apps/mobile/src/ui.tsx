/** Shared pieces for the phone app. Touch targets are at least 44 points. */
import { Feather } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { c, tone, type Tone } from './theme';

export type IconName = ComponentProps<typeof Feather>['name'];

export function Button({ label, onPress, variant = 'primary', icon, disabled, busy, small }: { label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'quiet' | 'danger'; icon?: IconName; disabled?: boolean; busy?: boolean; small?: boolean }) {
  const fg = variant === 'primary' ? c.accentInk : variant === 'danger' ? '#ffaba6' : variant === 'quiet' ? '#d6c8ff' : '#f3eefb';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [s.btn, small && s.btnSmall, s[`btn_${variant}`], (disabled || busy) && { opacity: 0.55 }, pressed && { opacity: 0.8 }]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Feather name={icon} size={18} color={fg} /> : null}
      <Text style={[s.btnText, small && { fontSize: 14 }, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Pill({ label, tone: t = 'accent', icon }: { label: string; tone?: Tone; icon?: IconName }) {
  return (
    <View style={[s.pill, { backgroundColor: tone[t].bg }]}>
      {icon && <Feather name={icon} size={13} color={tone[t].fg} />}
      <Text style={[s.pillText, { color: tone[t].fg }]}>{label}</Text>
    </View>
  );
}

export function Panel({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.panel, style]}>{children}</View>;
}

export function Field({ label, hint, ...rest }: { label: string; hint?: string } & TextInputProps) {
  return (
    <View style={{ gap: 7 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor="#857c94" style={s.input} {...rest} />
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Note({ text, tone: t = 'muted' }: { text: string; tone?: Tone }) {
  return (
    <View style={[s.note, { backgroundColor: tone[t].bg }]} accessibilityRole={t === 'danger' ? 'alert' : 'text'} accessibilityLiveRegion="polite">
      <Text style={{ color: t === 'muted' ? c.ink : tone[t].fg, fontSize: 14, lineHeight: 20 }}>{text}</Text>
    </View>
  );
}

export function Progress({ value, label }: { value: number; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: pct }} style={s.track}>
      <View style={[s.fill, { width: `${pct}%` }]} />
    </View>
  );
}

export const H1 = ({ children }: { children: ReactNode }) => <Text accessibilityRole="header" style={s.h1}>{children}</Text>;
export const H2 = ({ children }: { children: ReactNode }) => <Text accessibilityRole="header" style={s.h2}>{children}</Text>;
export const P = ({ children }: { children: ReactNode }) => <Text style={s.p}>{children}</Text>;
export const Small = ({ children }: { children: ReactNode }) => <Text style={s.small}>{children}</Text>;
export const Micro = ({ children }: { children: ReactNode }) => <Text style={s.micro}>{children}</Text>;

const s = StyleSheet.create({
  btn: { minHeight: 52, borderRadius: 30, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, borderWidth: 1, borderColor: 'transparent' },
  btnSmall: { minHeight: 44, paddingHorizontal: 17 },
  btn_primary: { backgroundColor: c.accent },
  btn_secondary: { backgroundColor: '#292334', borderColor: '#433a51' },
  btn_quiet: { backgroundColor: 'transparent' },
  btn_danger: { backgroundColor: 'transparent', borderColor: '#5a2f36' },
  btnText: { fontSize: 16, fontWeight: '700', letterSpacing: -0.3 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 26, paddingVertical: 5, paddingHorizontal: 11, borderRadius: 99, alignSelf: 'flex-start' },
  pillText: { fontSize: 12, fontWeight: '700' },
  panel: { backgroundColor: c.panel, borderColor: c.panelBorder, borderWidth: 1, borderRadius: 18, padding: 17, gap: 12 },
  label: { color: c.muted, fontSize: 13, fontWeight: '600' },
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: c.fieldBorder, backgroundColor: c.field, color: c.ink, paddingHorizontal: 14, fontSize: 16 },
  hint: { color: c.muted, fontSize: 12, lineHeight: 17 },
  note: { borderRadius: 12, padding: 12 },
  track: { height: 7, borderRadius: 9, backgroundColor: c.line, overflow: 'hidden' },
  fill: { height: 7, borderRadius: 9, backgroundColor: c.accent },
  h1: { color: c.ink, fontSize: 30, fontWeight: '800', letterSpacing: -1.2 },
  h2: { color: c.ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.5 },
  p: { color: c.muted, fontSize: 15, lineHeight: 22 },
  small: { color: c.muted, fontSize: 13, lineHeight: 18 },
  micro: { color: c.accent, fontSize: 11, fontWeight: '700', letterSpacing: 1.4, textTransform: 'uppercase' },
});
