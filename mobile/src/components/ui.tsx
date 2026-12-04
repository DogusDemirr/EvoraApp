import { useLocale, uiMessage } from '../i18n/runtime';
import { useState, type ComponentRef, type PropsWithChildren, type ReactNode, type Ref } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ColorValue, type TextInputProps, type TextProps, type StyleProp, type ViewStyle } from 'react-native';
import { copy as c } from '../i18n';
import { useAppTheme } from '../theme/useAppTheme';
import { radius, shadows, spacing, typography } from '../theme/tokens';

export function EvoraText({ variant = 'body', muted = false, style, ...props }: TextProps & { variant?: keyof typeof typography; muted?: boolean }) {
  useLocale();
  const { colors } = useAppTheme();
  return <Text {...props} children={props.accessibilityRole === 'alert' && typeof props.children === 'string' ? uiMessage(props.children) : props.children} style={[typography[variant], { color: muted ? colors.secondary : colors.text }, style]} />;
}

export type IconName = 'home' | 'bag' | 'check' | 'settings' | 'arrow' | 'plus' | 'back' | 'close' | 'bell' | 'people' | 'calendar' | 'leaf' | 'chart';
export function Icon({ name, color, size = 24 }: { name: IconName; color?: ColorValue; size?: number }) {
  useLocale();
  const { colors } = useAppTheme();
  const ink = color ?? colors.accent;
  const line = { position: 'absolute' as const, borderColor: ink, borderWidth: 1.7 };
  const shapes: Partial<Record<IconName, ViewStyle[]>> = {
    chart: [{ width: 4, height: 8, bottom: 2, left: 2, borderRadius: 1 }, { width: 4, height: 14, bottom: 2, left: 10, borderRadius: 1 }, { width: 4, height: 20, bottom: 2, left: 18, borderRadius: 1 }],
    home: [{ width: 14, height: 14, top: 7, left: 5, borderRadius: 3 }, { width: 12, height: 12, top: 3, left: 6, transform: [{ rotate: '45deg' }], borderRightWidth: 0, borderBottomWidth: 0 }, { width: 4, height: 7, bottom: 3, left: 10, borderBottomWidth: 0 }],
    bag: [{ width: 16, height: 15, top: 7, left: 4, borderRadius: 4 }, { width: 8, height: 8, top: 2, left: 8, borderRadius: 4 }],
    calendar: [{ width: 18, height: 17, top: 5, left: 3, borderRadius: 4 }, { width: 16, height: 1, top: 10, left: 4, borderBottomWidth: 0 }, { height: 5, top: 2, left: 8 }, { height: 5, top: 2, left: 16 }],
    people: [{ width: 8, height: 8, left: 5, top: 2, borderRadius: 5 }, { width: 14, height: 9, left: 2, top: 13, borderRadius: 8 }, { width: 6, height: 6, left: 16, top: 5, borderRadius: 5 }, { width: 5, height: 8, left: 18, top: 14, borderRadius: 4 }],
    bell: [{ width: 14, height: 15, top: 3, left: 5, borderTopLeftRadius: 9, borderTopRightRadius: 9, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 }, { width: 4, height: 2, left: 10, top: 21 }],
    leaf: [{ width: 16, height: 20, left: 5, top: 1, borderTopLeftRadius: 14, borderBottomRightRadius: 14, transform: [{ rotate: '20deg' }] }, { width: 1, height: 13, top: 8, left: 11, transform: [{ rotate: '38deg' }] }],
    settings: [{ width: 18, height: 18, left: 3, top: 3, borderRadius: 7 }, { width: 6, height: 6, left: 9, top: 9, borderRadius: 4 }],
  };
  const glyphs: Partial<Record<IconName, string>> = { check: '✓', arrow: '→', plus: '+', back: '‹', close: '×' };
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View style={{ width: 24, height: 24, transform: [{ scale: size / 24 }] }}>
      {shapes[name]?.map((shape, index) => <View key={index} style={[line, shape]} />)}
      {glyphs[name] ? <Text allowFontScaling={false} style={{ color: ink, fontSize: name === 'back' ? 32 : 24, lineHeight: 25, textAlign: 'center' }}>{glyphs[name]}</Text> : null}
    </View>
  </View>;
}

type ButtonProps = { label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; loading?: boolean; disabled?: boolean; icon?: IconName; accessibilityLabel?: string; accessibilityRole?: 'button' | 'link'; style?: StyleProp<ViewStyle> };
export function EvoraButton({ label, onPress, variant = 'primary', loading = false, disabled = false, icon, accessibilityLabel, accessibilityRole = 'button', style }: ButtonProps) {
  useLocale();
  const { colors } = useAppTheme();
  const foreground = variant === 'primary' ? colors.onAccent : variant === 'danger' ? colors.danger : colors.accent;
  const background = variant === 'primary' ? colors.accent : variant === 'danger' ? colors.dangerSoft : variant === 'secondary' ? colors.accentSoft : 'transparent';
  return <Pressable accessibilityRole={accessibilityRole} accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled: disabled || loading, busy: loading }} disabled={disabled || loading} onPress={onPress}
    style={({ pressed }) => [styles.button, { backgroundColor: background, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 }, style]}>
    {loading ? <ActivityIndicator color={foreground} /> : icon ? <Icon name={icon} color={foreground} size={20} /> : null}
    <EvoraText variant="label" style={{ color: foreground, textAlign: 'center', flexShrink: 1 }}>{label}</EvoraText>
  </Pressable>;
}

export function EvoraTextInput({ label, error, hint, inputRef, ...props }: TextInputProps & { label: string; error?: string; hint?: string; inputRef?: Ref<ComponentRef<typeof TextInput>> }) {
  useLocale();
  const { colors } = useAppTheme();
  const [focused, setFocused] = useState(false);
  return <View style={styles.field}>
    <EvoraText variant="label">{label}</EvoraText>
    <TextInput {...props} ref={inputRef} accessibilityLabel={label} accessibilityHint={error ? uiMessage(error) : hint} placeholderTextColor={colors.secondary}
      onFocus={event => { setFocused(true); props.onFocus?.(event); }} onBlur={event => { setFocused(false); props.onBlur?.(event); }}
      style={[styles.input, typography.body, { color: colors.text, backgroundColor: colors.surface, borderColor: error ? colors.danger : focused ? colors.accent : colors.controlBorder, borderWidth: focused || error ? 2 : 1 }, props.style]} />
    {error ? <EvoraText accessibilityRole="alert" accessibilityLiveRegion="polite" variant="caption" style={{ color: colors.danger }}>{uiMessage(error)}</EvoraText> : hint ? <EvoraText muted variant="caption">{hint}</EvoraText> : null}
  </View>;
}

export function EvoraCard({ children, style, tone = 'surface' }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; tone?: 'surface' | 'hero' | 'soft' }>) {
  useLocale();
  const { colors, dark } = useAppTheme();
  return <View style={[styles.card, !dark && tone === 'surface' ? shadows.card : shadows.none, { backgroundColor: tone === 'hero' ? colors.hero : tone === 'soft' ? colors.accentSoft : colors.surface, borderColor: tone === 'surface' ? colors.border : 'transparent' }, style]}>{children}</View>;
}

export function EvoraBadge({ label, tone = 'accent' }: { label: string; tone?: 'accent' | 'muted' | 'warning' }) {
  useLocale();
  const { colors } = useAppTheme();
  return <View style={[styles.badge, { backgroundColor: tone === 'warning' ? colors.warningSoft : tone === 'muted' ? colors.raised : colors.accentSoft }]}>
    <EvoraText variant="caption" style={{ color: tone === 'warning' ? colors.warning : tone === 'muted' ? colors.secondary : colors.accent }}>{label}</EvoraText>
  </View>;
}

export function EvoraAvatar({ name, initials, size = 40 }: { name: string; initials: string; size?: number }) {
  useLocale();
  const { colors } = useAppTheme();
  return <View accessibilityLabel={name} accessible style={{ width: size, minHeight: size, borderRadius: size / 2, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', padding: 4 }}>
    <EvoraText allowFontScaling={false} variant="label" style={{ color: colors.accent }}>{initials}</EvoraText>
  </View>;
}

export function EvoraHeader({ title, subtitle, onBack, right, titleMaxLines }: { title: string; subtitle?: string; onBack?: () => void; right?: ReactNode; titleMaxLines?: number }) {
  useLocale();
  return <View style={{ gap: spacing.md }}>
    {onBack ? <View style={styles.row}><EvoraButton label={c.back} icon="back" variant="ghost" onPress={onBack} />{right}</View> : null}
    <View style={styles.row}><View style={{ flex: 1, gap: spacing.sm }}>
      <EvoraText variant="title" accessibilityRole="header" accessibilityLabel={title} numberOfLines={titleMaxLines} ellipsizeMode="tail">{title}</EvoraText>
      {subtitle ? <EvoraText muted>{subtitle}</EvoraText> : null}
    </View>{!onBack ? right : null}</View>
  </View>;
}

export function EvoraEmptyState({ title, description, action, onAction, icon = 'leaf' }: { title: string; description: string; action: string; onAction: () => void; icon?: IconName }) {
  useLocale();
  const { colors } = useAppTheme();
  return <EvoraCard style={styles.empty}>
    <View style={[styles.stateIcon, { backgroundColor: colors.accentSoft }]}><Icon name={icon} size={32} /></View>
    <EvoraText variant="heading" style={styles.center}>{title}</EvoraText><EvoraText muted style={styles.center}>{description}</EvoraText>
    <EvoraButton label={action} onPress={onAction} variant="secondary" />
  </EvoraCard>;
}

export function EvoraLoading({ label = c.loading }: { label?: string }) {
  useLocale();
  const { colors } = useAppTheme();
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }} style={{ padding: spacing.xl, gap: spacing.lg }}>
    <ActivityIndicator color={colors.accent} /><EvoraText muted style={styles.center}>{label}</EvoraText>
    {[100, 80, 60].map(width => <View key={width} style={{ height: 14, width: `${width}%`, borderRadius: radius.sm, backgroundColor: colors.raised }} />)}
  </View>;
}

export function EvoraErrorState({ title = c.errorTitle, description = c.errorBody, action = c.retry, onRetry }: { title?: string; description?: string; action?: string; onRetry: () => void }) {
  useLocale();
  return <View accessibilityLiveRegion="polite"><EvoraEmptyState title={uiMessage(title)} description={uiMessage(description)} action={action} onAction={onRetry} icon="close" /></View>;
}

export function EvoraModal({ visible, title, description, children, onClose, closeLabel }: PropsWithChildren<{ visible: boolean; title: string; description?: string; onClose: () => void; closeLabel?: string }>) {
  useLocale();
  const { colors } = useAppTheme();
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.modalScrim, { backgroundColor: colors.scrim }]}>
      <View accessibilityViewIsModal style={[styles.modal, { backgroundColor: colors.surface }]}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.lg }}>
        <EvoraText variant="heading" accessibilityRole="header">{title}</EvoraText>
        {description ? <EvoraText muted>{description}</EvoraText> : null}
        {children}<EvoraButton label={closeLabel ?? c.cancel} variant="ghost" onPress={onClose} />
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

export function EvoraListItem({ title, subtitle, icon, onPress, right }: { title: string; subtitle?: string; icon?: IconName; onPress?: () => void; right?: ReactNode }) {
  useLocale();
  const { colors } = useAppTheme();
  const content = <>{icon ? <View style={[styles.iconTile, { backgroundColor: colors.accentSoft }]}><Icon name={icon} /></View> : null}
    <View style={{ flex: 1, gap: 3 }}><EvoraText variant="label">{title}</EvoraText>{subtitle ? <EvoraText muted variant="caption">{subtitle}</EvoraText> : null}</View>
    {right ?? (onPress ? <Icon name="arrow" color={colors.secondary} size={20} /> : null)}</>;
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => [styles.listItem, { opacity: pressed ? 0.65 : 1 }]}>{content}</Pressable> : <View style={styles.listItem}>{content}</View>;
}

export function EvoraCheckbox({ label, checked, onChange, description }: { label: string; checked: boolean; onChange: () => void; description?: string }) {
  useLocale();
  const { colors } = useAppTheme();
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityHint={description} accessibilityState={{ checked }} onPress={onChange} style={styles.checkboxRow}>
    <View style={{ width: 25, height: 25, borderRadius: 8, borderWidth: checked ? 0 : 1.5, borderColor: colors.secondary, backgroundColor: checked ? colors.accent : colors.surface, alignItems: 'center', justifyContent: 'center' }}>
      {checked ? <Icon name="check" size={18} color={colors.onAccent} /> : null}
    </View>
    <View style={{ flex: 1, gap: 3 }}><EvoraText style={{ textDecorationLine: checked ? 'line-through' : 'none', color: checked ? colors.secondary : colors.text }}>{label}</EvoraText>
      {description ? <EvoraText muted variant="caption">{description}</EvoraText> : null}</View>
  </Pressable>;
}

export function EvoraDateField({ value, onChange, error }: { value: string; onChange: (value: string) => void; error?: string }) {
  useLocale();
  return <View style={{ gap: spacing.sm }}><EvoraTextInput label={c.dueDate} value={value} onChangeText={onChange} error={error} hint={c.dateHint} placeholder={c.datePlaceholder} autoCapitalize="none" maxLength={10} />
    <View style={styles.wrap}>{['2026-11-18', '2026-11-19', '2026-11-20'].map(date => <EvoraButton key={date} label={date} variant={date === value ? 'secondary' : 'ghost'} onPress={() => onChange(date)} style={{ minHeight: 48 }} />)}</View>
  </View>;
}

export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  button: { minHeight: 52, paddingVertical: 14, paddingHorizontal: 18, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  field: { gap: spacing.sm }, input: { minHeight: 56, borderRadius: radius.md, paddingHorizontal: spacing.lg, paddingVertical: 14 },
  card: { padding: spacing.xl, borderRadius: radius.lg, borderWidth: 1, gap: spacing.lg },
  badge: { borderRadius: radius.pill, paddingVertical: 4, paddingHorizontal: 10, alignSelf: 'flex-start' },
  empty: { paddingVertical: spacing.xxl, alignItems: 'center' }, center: { textAlign: 'center' },
  stateIcon: { width: 68, height: 68, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  modalScrim: { flex: 1, justifyContent: 'center', padding: spacing.xl },
  modal: { borderRadius: radius.lg, padding: spacing.xl, gap: spacing.lg, maxWidth: 520, width: '100%', alignSelf: 'center', maxHeight: '90%' },
  listItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.md, minHeight: 64 },
  iconTile: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  checkboxRow: { minHeight: 56, paddingVertical: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
