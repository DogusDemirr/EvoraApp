import { useLocale } from '../../i18n/runtime';
import { useLocalSearchParams } from 'expo-router';
import { TaskEditorScreen } from '../../screens/TaskScreens';
export default function TaskRoute() {
  useLocale();
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  return <TaskEditorScreen id={Array.isArray(id) ? id[0] : id} />;
}
