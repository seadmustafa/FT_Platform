import { memo, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text as RNText, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { ApiError, errorKey, foodSvg, iconSvg, type IconName } from '@ft/shared';
import { useApp } from './app';

export * from './app';
export * from './storage';

interface TxtProps extends TextProps { size?: number; bold?: boolean; display?: boolean; muted?: boolean; color?: string; center?: boolean }
export function Txt({ size = 16, bold, display, muted, color, center, style, ...props }: TxtProps) {
  const { c } = useApp();
  return (
    <RNText maxFontSizeMultiplier={1.5} accessibilityRole={display && size >= 26 ? 'header' : undefined}
      style={[{ fontFamily: display ? 'Display' : bold ? 'BodyBold' : 'Body', fontSize: size, lineHeight: size * (display ? 1.08 : 1.36), color: color ?? (muted ? c.muted : c.text), textAlign: center ? 'center' : undefined, letterSpacing: display && size > 40 ? -size * 0.035 : 0 }, style]} {...props} />
  );
}

export const Icon = memo(function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const { c } = useApp();
  return <SvgXml xml={iconSvg(name, color ?? c.text)} width={size} height={size} />;
});

const RATIO: Record<string, number> = { bowl: 96 / 140, rice: 96 / 140, fries: 1.1, cup: 1.5, sticks: 90 / 140, churros: 90 / 140, sauce: 0.8 };
/** Vizatimi i produktit brenda një kutie me këtë gjerësi; gota dhe patatet ngushtohen që të mos dalin më të larta se tacos-i. */
export const Food = memo(function Food({ art, width = 104 }: { art: string; width?: number }) {
  const ratio = RATIO[art] ?? 132 / 220;
  const w = ratio > 1 ? (width * 0.78) / ratio : width;
  return <View accessible={false} style={{ width, alignItems: 'center' }}><SvgXml xml={foodSvg(art)} width={w} height={w * ratio} /></View>;
});

export function Logo({ size = 30, color }: { size?: number; color?: string }) {
  const { c } = useApp();
  return <RNText allowFontScaling={false} accessibilityLabel="French Tacos" style={{ fontFamily: 'Logo', fontSize: size, lineHeight: size * 0.9, letterSpacing: -size * 0.03, color: color ?? c.text }}>{'FRENCH\nTACOS'}</RNText>;
}

export function Row({ children, gap = 12, between, wrap, style }: { children: ReactNode; gap?: number; between?: boolean; wrap?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap, justifyContent: between ? 'space-between' : undefined, flexWrap: wrap ? 'wrap' : undefined }, style]}>{children}</View>;
}

export type ButtonKind = 'accent' | 'strong' | 'soft' | 'outline' | 'danger' | 'ok' | 'plain';
export function Button({ title, detail, kind = 'soft', icon, height = 52, size = 17, busy, disabled, onPress, style, label }: {
  title?: string; detail?: string; kind?: ButtonKind; icon?: IconName; height?: number; size?: number; busy?: boolean; disabled?: boolean; onPress?: () => void; style?: StyleProp<ViewStyle>; label?: string;
}) {
  const { c } = useApp();
  const look: Record<ButtonKind, [string, string]> = { accent: [c.accent, c.onAccent], strong: [c.strong, c.onStrong], soft: [c.sunken, c.text], outline: ['transparent', c.text], danger: [c.danger, c.onDanger], ok: [c.ok, c.onOk], plain: ['transparent', c.text] };
  const [bg, fg] = look[kind];
  const off = disabled || busy;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!off, busy: !!busy }} disabled={off} onPress={onPress}
      style={({ pressed }) => [{ minHeight: height, minWidth: 44, borderRadius: 9, backgroundColor: bg, borderWidth: kind === 'outline' ? 2 : 0, borderColor: c.control, paddingHorizontal: title ? 18 : 10, flexDirection: 'row', alignItems: 'center', justifyContent: detail ? 'space-between' : 'center', gap: 9, opacity: off ? 0.45 : pressed ? 0.78 : 1 }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : icon && <Icon name={icon} color={fg} />}
      {title && <Txt bold size={size} color={fg} style={{ flexShrink: 1 }}>{title}</Txt>}
      {detail && <Txt bold size={size} color={fg}>{detail}</Txt>}
    </Pressable>
  );
}

/** Zgjedhje që qëndron e shtypur: mishi, salca, madhësia, etiketat. */
export function Choice({ title, detail, on, disabled, danger, role = 'checkbox', onPress, style }: { title: string; detail?: string; on: boolean; disabled?: boolean; danger?: boolean; role?: 'checkbox' | 'radio'; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const { c } = useApp();
  const color = on ? (danger ? c.dangerText : c.text) : c.text;
  return (
    <Pressable accessibilityRole={role} accessibilityLabel={title} accessibilityState={{ checked: on, disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [{ minHeight: 48, borderRadius: 9, borderWidth: 2, borderColor: on ? (danger ? c.danger : c.strong) : c.line, backgroundColor: on ? (danger ? c.dangerSoft : c.accentSoft) : 'transparent', paddingHorizontal: 13, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 }, style]}>
      <Txt bold={on} color={color} style={{ flexShrink: 1 }}>{title}</Txt>
      {detail ? <Txt muted={!on} size={15}>{detail}</Txt> : on ? <Icon name={danger ? 'x' : 'ok'} size={17} color={color} /> : null}
    </Pressable>
  );
}

export function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  const { c } = useApp();
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on }} hitSlop={8} onPress={() => onChange(!on)}
      style={{ width: 54, height: 32, borderRadius: 16, padding: 3, backgroundColor: on ? c.ok : c.control, alignItems: on ? 'flex-end' : 'flex-start' }}>
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#fff' }} />
    </Pressable>
  );
}

export function Field({ label, hint, style, box, ...props }: TextInputProps & { label: string; hint?: string; box?: StyleProp<ViewStyle> }) {
  const { c } = useApp();
  return (
    <View style={[{ gap: 6 }, box]}>
      <Txt bold size={15}>{label}</Txt>
      <TextInput accessibilityLabel={label} placeholderTextColor={c.muted} maxFontSizeMultiplier={1.5}
        style={[{ minHeight: 54, borderRadius: 9, borderWidth: 2, borderColor: c.control, backgroundColor: c.surface, color: c.text, paddingHorizontal: 14, fontFamily: 'Body', fontSize: 17 }, props.multiline ? { minHeight: 92, paddingTop: 13, textAlignVertical: 'top' } : null, style]} {...props} />
      {hint && <Txt muted size={14}>{hint}</Txt>}
    </View>
  );
}

export function Tag({ title, bg, fg, icon }: { title: string; bg?: string; fg?: string; icon?: IconName }) {
  const { c } = useApp();
  return <Row gap={5} style={{ backgroundColor: bg ?? c.sunken, borderRadius: 6, paddingHorizontal: 9, paddingVertical: 4 }}>{icon && <Icon name={icon} size={16} color={fg ?? c.text} />}<Txt bold size={14} color={fg ?? c.text}>{title}</Txt></Row>;
}

export function Divider() {
  const { c } = useApp();
  return <View style={{ height: 1, backgroundColor: c.line }} />;
}

export function Loading() {
  const { c } = useApp();
  return <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator color={c.muted} /></View>;
}

export function ErrorNotice({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { c, t } = useApp();
  if (!error) return null;
  return (
    <Row between style={{ backgroundColor: c.dangerSoft, borderRadius: 10, padding: 14 }}>
      <Txt accessibilityRole="alert" bold color={c.dangerText} style={{ flex: 1 }}>{t(errorKey(error instanceof ApiError ? error.code : 'unknown'))}</Txt>
      {onRetry && <Button title={t('common.retry')} height={44} onPress={onRetry} />}
    </Row>
  );
}

/** Korniza e çdo ekrani: titulli me kthim, përmbajtja që lëviz dhe butoni i poshtëm gjithmonë në dukje. */
export function Screen({ title, right, onBack, footer, children, bg, scroll = true, tab, padded = true }: {
  title?: string; right?: ReactNode; onBack?: () => void; footer?: ReactNode; children: ReactNode; bg?: string; scroll?: boolean; tab?: boolean; padded?: boolean;
}) {
  const { c, t } = useApp();
  const insets = useSafeAreaInsets();
  const inner = { width: '100%', maxWidth: 560, alignSelf: 'center' } as const;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: bg ?? c.bg, paddingTop: insets.top }}>
      {(title !== undefined || onBack) && (
        <Row between style={[inner, { minHeight: 56, paddingHorizontal: 18 }]}>
          <Row style={{ flex: 1 }}>
            {onBack && <Pressable accessibilityRole="button" accessibilityLabel={t('common.back')} hitSlop={12} onPress={onBack}><Icon name="back" size={26} /></Pressable>}
            <Txt bold size={19} numberOfLines={1} style={{ flex: 1 }}>{title}</Txt>
          </Row>
          {right}
        </Row>
      )}
      {scroll ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[inner, { paddingHorizontal: padded ? 18 : 0, paddingBottom: 28, flexGrow: 1 }]}>{children}</ScrollView> : <View style={[inner, { flex: 1, paddingHorizontal: padded ? 18 : 0 }]}>{children}</View>}
      {footer && <View style={{ borderTopWidth: 1, borderColor: c.line, backgroundColor: bg ?? c.bg }}><View style={[inner, { padding: 14, paddingBottom: tab ? 14 : Math.max(14, insets.bottom), gap: 10 }]}>{footer}</View></View>}
    </KeyboardAvoidingView>
  );
}
