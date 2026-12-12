import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useSession } from '@/auth/session';
import { TabBar } from '@/ui/TabBar';
import { Easing, View } from 'react-native';
import { color, motion } from '@/ui/theme';

export default function TabsLayout() {
  const { user, shop, locked } = useSession();
  if (!user || locked) return <Redirect href="/" />;
  // The start screen loads the shop's details before opening Home; never bounce back to it for them
  // (that bounced forever when the app opened without the PIN screen).
  if (!shop) return <View style={{ flex: 1, backgroundColor: color.glaze }} />;
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: color.glaze },
        animation: 'fade',
        transitionSpec: { animation: 'timing', config: { duration: motion.fast, easing: Easing.out(Easing.quad) } },
      }}
    >
      <Tabs.Screen name="home" />
      <Tabs.Screen name="sales" />
      <Tabs.Screen name="products" />
      <Tabs.Screen name="customers" />
    </Tabs>
  );
}
