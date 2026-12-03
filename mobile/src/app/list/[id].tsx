import { useLocale } from '../../i18n/runtime';
import { useLocalSearchParams } from 'expo-router';
import { ShoppingDetailScreen } from '../../screens/ShoppingScreens';
export default function ListRoute() {
  useLocale();
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  return <ShoppingDetailScreen id={Array.isArray(id) ? id[0] : id ?? ''} />;
}
