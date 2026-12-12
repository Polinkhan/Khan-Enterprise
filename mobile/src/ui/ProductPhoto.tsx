// An item's photo, or its icon when it has none. Photos come from the server with the session
// token; the ?v= in the URL changes whenever the photo does, so a cached copy is never stale.
import { useState } from 'react';
import { Image, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '@/auth/session';
import { API_URL } from '@/config';
import { useI18n } from '@/i18n';
import { IconTile, Sheet, Group, Row, Notice, T, Tap, color, type IconName } from './kit';
import { pickPhoto, type PickedPhoto } from './photo';

export function ProductPhoto({ id, photoAt, localUri, size = 40, icon = 'cube', tone = color.cobalt }: {
  id?: string; photoAt?: number | null; localUri?: string | null; size?: number; icon?: IconName; tone?: string;
}) {
  const { apiToken } = useSession();
  const [failedFor, setFailedFor] = useState<number | null>(null);
  const style = { width: size, height: size, borderRadius: size / 3.2, backgroundColor: color.line };
  if (localUri) return <Image source={{ uri: localUri }} style={style} />;
  if (!id || !photoAt || !apiToken || failedFor === photoAt) return <IconTile icon={icon} tone={tone} size={size} />;
  return (
    <Image
      source={{ uri: `${API_URL}/api/products/${id}/photo?v=${photoAt}`, headers: { authorization: `Bearer ${apiToken}` } }}
      onError={() => setFailedFor(photoAt)}
      style={style}
    />
  );
}

/**
 * A tappable photo square: tap to take a photo or pick one from the gallery (or remove it).
 * The screen decides what happens with the picked photo (upload now, or after the item is saved).
 */
export function PhotoSlot({ id, photoAt, localUri, size = 92, onPicked, onRemove, disabled }: {
  id?: string; photoAt?: number | null; localUri?: string | null; size?: number;
  onPicked: (p: PickedPhoto) => void | Promise<void>; onRemove?: () => void | Promise<void>; disabled?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const has = !!localUri || !!photoAt;

  async function choose(from: 'camera' | 'library') {
    setErr(null);
    try {
      const p = await pickPhoto(from);
      if (p === 'denied') return setErr(t('photo.denied'));
      if (!p) return;
      setOpen(false);
      await onPicked(p);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <>
      <Tap disabled={disabled} onPress={() => { setErr(null); setOpen(true); }} accessibilityLabel={t('photo.title')}>
        {has ? (
          <View>
            <ProductPhoto id={id} photoAt={photoAt} localUri={localUri} size={size} />
            {disabled ? null : (
              <View style={{ position: 'absolute', right: -4, bottom: -4, width: 28, height: 28, borderRadius: 14,
                backgroundColor: color.cobalt, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: color.glaze }}>
                <Ionicons name="camera" size={14} color="#fff" />
              </View>
            )}
          </View>
        ) : (
          <View style={{ width: size, height: size, borderRadius: size / 3.2, borderWidth: 1.5, borderStyle: 'dashed',
            borderColor: color.lineStrong, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
            <Ionicons name="camera-outline" size={size * 0.28} color={disabled ? color.faint : color.cobalt} />
            {disabled ? null : <T v="micro" c={color.cobalt}>{t('photo.add')}</T>}
          </View>
        )}
      </Tap>
      <Sheet visible={open} onClose={() => setOpen(false)} title={t('photo.title')}>
        <Notice text={err} />
        <Group>
          <Row title={t('photo.camera')} left={<IconTile icon="camera" />} onPress={() => choose('camera')} />
          <Row title={t('photo.library')} left={<IconTile icon="images" />} onPress={() => choose('library')} last={!onRemove || !has} />
          {onRemove && has ? (
            <Row title={t('photo.remove')} titleColor={color.khata} left={<IconTile icon="trash" tone={color.khata} />} last
              onPress={async () => { setOpen(false); await onRemove(); }} />
          ) : null}
        </Group>
      </Sheet>
    </>
  );
}
