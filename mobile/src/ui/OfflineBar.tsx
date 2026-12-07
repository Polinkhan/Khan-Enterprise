import { View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '@/auth/session';
import { useI18n } from '@/i18n';
import { T, Tap, color, motion, space } from './kit';

/** The app works only online: say so plainly when the server can't be reached, with a retry. */
export function OfflineBar() {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { offline, user, locked, retry } = useSession();
  if (!offline || !user || locked) return null;
  return (
    <Animated.View entering={FadeIn.duration(motion.base)} exiting={FadeOut.duration(motion.fast)}
      style={{ position: 'absolute', top: insets.top + 6, left: space.lg, right: space.lg, zIndex: 50 }}>
      <View style={{
        flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: color.ink, borderRadius: 14,
        paddingVertical: 10, paddingHorizontal: 14,
      }}>
        <Ionicons name="cloud-offline-outline" size={18} color="#fff" />
        <T v="caption" c="#fff" style={{ flex: 1 }}>{t('offline.bar')}</T>
        <Tap onPress={retry} accessibilityLabel={t('offline.retry')}>
          <T v="label" c="#9CC3FF">{t('offline.retry')}</T>
        </Tap>
      </View>
    </Animated.View>
  );
}
