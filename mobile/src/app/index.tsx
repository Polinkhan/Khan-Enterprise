import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useSession } from '@/auth/session';
import { color } from '@/ui/theme';

export default function Index() {
  const { ready, shop, user } = useSession();
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: color.glaze }}>
        <ActivityIndicator color={color.cobalt} size="large" />
      </View>
    );
  }
  if (!shop) return <Redirect href="/setup" />;
  if (!user) return <Redirect href="/login" />;
  return <Redirect href="/home" />;
}
