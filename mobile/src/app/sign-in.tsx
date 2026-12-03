import { useLocale } from '../i18n/runtime';
import { AuthScreen } from '../screens/AuthScreen';
export default function SignInRoute() {
  useLocale(); return <AuthScreen mode="sign-in" />; }
