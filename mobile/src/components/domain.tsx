import { useLocale } from '../i18n/runtime';
import { Pressable, View } from 'react-native';
import type { DemoMember, DemoShoppingItem, DemoTask } from '../demo/types';
import { copy as c } from '../i18n';
import { useAppTheme } from '../theme/useAppTheme';
import { EvoraAvatar, EvoraBadge, EvoraCard, EvoraCheckbox, EvoraText, Icon, styles } from './ui';

export function formatDemoDate(date: string): string {
  const parts = date.split('-');
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}
export function EvoraTaskCard({ task, member, onToggle, onEdit }: { task: DemoTask; member?: DemoMember; onToggle: () => void; onEdit: () => void }) {
  useLocale();
  const { colors } = useAppTheme();
  return <EvoraCard style={{ padding: 18, gap: 10 }}>
    <View style={styles.row}><EvoraBadge label={task.status === 'done' ? c.done : c.pending} tone={task.status === 'done' ? 'accent' : 'warning'} />
      <Pressable accessibilityRole="button" accessibilityLabel={`${task.title}: ${c.edit}`} onPress={onEdit} style={{ minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' }}><Icon name="arrow" color={colors.secondary} /></Pressable>
    </View>
    <EvoraCheckbox label={task.title} checked={task.status === 'done'} onChange={onToggle} />
    <View style={[styles.row, { flexWrap: 'wrap' }]}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <EvoraAvatar name={member?.name ?? c.member} initials={member?.initials ?? 'D'} size={30} /><EvoraText variant="caption" muted>{member?.name ?? c.member}</EvoraText>
    </View><View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Icon name="calendar" size={16} color={colors.secondary} /><EvoraText variant="caption" muted>{formatDemoDate(task.dueDate)}</EvoraText></View></View>
  </EvoraCard>;
}
export function EvoraShoppingItem({ item, onToggle }: { item: DemoShoppingItem; onToggle: () => void }) {
  useLocale();
  const { colors } = useAppTheme();
  return <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border }}><EvoraCheckbox label={item.name} description={item.quantity} checked={item.checked} onChange={onToggle} /></View>;
}
