import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerChangeEvent } from '@react-native-community/datetimepicker';
import { EvoraButton, EvoraModal, EvoraText, styles } from './ui';
import { useAppTheme } from '../theme/useAppTheme';
import { localeTag, uiMessage, useLocale, uxCopy as c } from '../i18n/runtime';
import { taskCopy } from '../tasks/copy';
import { localFields, localToUtc } from '../tasks/dates';
export type DateTimeFields = { date: string; time: string };
type Mode = 'date' | 'time';
export function EvoraDateTimePicker({ value, onChange, error, disabled = false, dateOnly = false, label }: { value: DateTimeFields; onChange: (value: DateTimeFields) => void; error?: string; disabled?: boolean; dateOnly?: boolean; label?: string }) {
  const locale = useLocale(); const { dark, colors } = useAppTheme();
  const [mode, setMode] = useState<Mode | null>(null); const [candidate, setCandidate] = useState(new Date()); const [failure, setFailure] = useState(false);
  const active = useRef<Mode | null>(null); const mounted = useRef(true); const generation = useRef(0);
  const dismiss = useCallback(() => {
    const old = active.current; generation.current++; active.current = null;
    if (Platform.OS === 'android' && old) void DateTimePickerAndroid.dismiss(old).catch(() => undefined);
    if (mounted.current) setMode(null);
  }, []);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => () => { dismiss(); }, [locale, dismiss]);
  const commit = (selected: Date, selectedMode: Mode, version: number) => {
    if (!mounted.current || version !== generation.current) return;
    const fields = localFields(selected.toISOString());
    const next = selectedMode === 'date' ? { date: fields.date, time: value.time } : { date: value.date, time: fields.time };
    if (next.date && next.time && localToUtc(next.date, next.time) === undefined) { setFailure(true); return; }
    setFailure(false); onChange(next);
  };
  const open = (nextMode: Mode) => {
    if (disabled || active.current) return;
    Keyboard.dismiss(); setFailure(false);
    if (Platform.OS === 'web') { setFailure(true); return; }
    const [year, month, day] = value.date.split('-').map(Number); const [hour, minute] = value.time.split(':').map(Number);
    // Time dialogs use a stable date so selecting a nonexistent DST wall time is not
    // silently normalised before we combine the chosen hour with the user's real date.
    const date = nextMode === 'time' ? new Date(2020, 0, 15, Number.isFinite(hour) ? hour : 9, Number.isFinite(minute) ? minute : 0)
      : value.date ? new Date(year, month - 1, day, 12) : new Date();
    active.current = nextMode; setMode(nextMode); setCandidate(date); const version = ++generation.current;
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: date, mode: nextMode, display: nextMode === 'date' ? 'calendar' : 'clock', is24Hour: locale === 'tr',
        minimumDate: nextMode === 'date' ? new Date(2000, 0, 1) : undefined, maximumDate: nextMode === 'date' ? new Date(9998, 11, 31) : undefined,
        positiveButton: { label: c.select, textColor: colors.accent }, negativeButton: { label: c.close }, neutralButton: { label: c.clear },
        onValueChange: (_event: DateTimePickerChangeEvent, selected: Date) => { if (version !== generation.current) return; commit(selected, nextMode, version); dismiss(); },
        onDismiss: () => { if (version === generation.current) dismiss(); }, onNeutralButtonPress: () => { if (!mounted.current || version !== generation.current) return; onChange({ date: '', time: '' }); setFailure(false); dismiss(); },
      });
    }
  };
  const dateLabel = value.date ? new Date(value.date + 'T12:00:00').toLocaleDateString(localeTag(), { year: 'numeric', month: 'long', day: 'numeric' }) : c.notSelected;
  const timeLabel = value.time ? new Date(`2020-01-15T${value.time}:00`).toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit' }) : c.notSelected;
  return <View style={{ gap: 12 }}>
    <EvoraText variant="label">{label ?? c.date}</EvoraText><EvoraButton label={dateLabel} accessibilityLabel={label ?? c.chooseDate} disabled={disabled || !!mode} variant="secondary" icon="calendar" onPress={() => open('date')} />
    {!dateOnly ? <><EvoraText variant="label">{c.time}</EvoraText><EvoraButton label={timeLabel} accessibilityLabel={c.chooseTime} disabled={disabled || !!mode} variant="secondary" onPress={() => open('time')} /></> : null}
    {value.date || value.time ? <EvoraButton label={c.clear} disabled={disabled} variant="ghost" onPress={() => { dismiss(); setFailure(false); onChange({ date: '', time: '' }); }} /> : null}
    {error || failure ? <EvoraText accessibilityRole="alert">{error ? uiMessage(error) : Platform.OS === 'web' ? c.pickerUnavailable : taskCopy.dateError}</EvoraText> : null}
    <EvoraText muted variant="caption">{c.nativeLocale}</EvoraText>
    {Platform.OS === 'ios' ? <EvoraModal visible={!!mode} title={mode === 'date' ? c.chooseDate : c.chooseTime} onClose={dismiss}>
      {mode ? <DateTimePicker value={candidate} mode={mode} display="spinner" locale={localeTag()} themeVariant={dark ? 'dark' : 'light'} onValueChange={(_event, date) => setCandidate(date)} /> : null}
      <View style={styles.wrap}><EvoraButton label={c.select} onPress={() => { if (mode) commit(candidate, mode, generation.current); dismiss(); }} /><EvoraButton label={c.clear} variant="ghost" onPress={() => { onChange({ date: '', time: '' }); dismiss(); }} /></View>
    </EvoraModal> : null}
  </View>;
}
