import { useLocale } from '../i18n/runtime';
import { AuthScreen } from '../screens/AuthScreen';
export default function SignUpRoute() {
  useLocale(); return <AuthScreen mode="sign-up" />; }
