import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useSession } from '@/auth/session';
import { TabBar } from '@/ui/TabBar';
import { color } from '@/ui/theme';

export default function TabsLayout() {
  const { user, shop } = useSession();
  if (!user || !shop) return <Redirect href="/" />;
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.glaze } }}
    >
      <Tabs.Screen name="home" />
      <Tabs.Screen name="sales" />
      <Tabs.Screen name="products" />
      <Tabs.Screen name="customers" />
    </Tabs>
  );
}
