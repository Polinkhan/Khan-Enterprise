import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useSession } from '@/auth/session';
import { color } from '@/ui/theme';

export default function Index() {
  const { ready, user, locked } = useSession();
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: color.glaze }}>
        <ActivityIndicator color={color.cobalt} size="large" />
      </View>
    );
  }
  // Not signed in: mobile number + password. Signed in on this phone: just the PIN.
  if (!user) return <Redirect href="/login" />;
  if (locked) return <Redirect href="/unlock" />;
  return <Redirect href="/home" />;
}
