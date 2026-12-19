import React, { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image as PhotoIcon, X } from 'lucide-react-native';
import { photoUri } from '../data/photo';
import { useListsStore } from '../store/lists';
import { useReducedMotion } from './Dialogs';
import { t } from '../i18n';
import { fontFamily, radius, space, target, type as ty, useTheme } from '../theme';

export function PhotoButton({ id, name, onOpen }: { id: string; name: string; onOpen: () => void }) {
  const { c } = useTheme();
  const present = useListsStore(st => !!st.photos.get(id)?.digest);
  if (!present) return null;
  return <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={t('photo.view', { name })}
    style={({ pressed }) => [s.icon, pressed && s.pressed]}>
    <PhotoIcon size={19} color={c.fgMuted} strokeWidth={1.6} />
  </Pressable>;
}

export function PhotoViewer({ id, onClose }: { id: string; onClose: () => void }) {
  const reduced = useReducedMotion();
  const photo = useListsStore(st => st.photos.get(id));
  const list = useListsStore(st => st.lists[0]);
  const name = list?.items.find(i => i.id === id && i.deletedAt == null)?.name;
  const [failed, setFailed] = useState<string>();
  const [retry, setRetry] = useState(0);
  const secret = list?.shareIdentity?.secret;
  const visible = !!photo?.digest && name != null;
  React.useEffect(() => { if (!visible) onClose(); }, [visible, onClose]);
  if (!visible) return null;
  const error = failed === photo.digest;
  return <Modal onRequestClose={onClose} animationType={reduced ? 'none' : 'fade'} statusBarTranslucent>
    <SafeAreaView style={s.screen}>
      <View style={s.bar}>
        <Text style={s.title} numberOfLines={2} accessibilityRole="header">{name}</Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')}
          style={({ pressed }) => [s.icon, pressed && s.pressed]}>
          <X color="white" size={24} />
        </Pressable>
      </View>
      {photo.data && !error ? <Image key={`${photo.digest}-${retry}`} style={s.image}
        accessibilityLabel={t('photo.view', { name })} source={{ uri: photoUri(photo.data) }}
        resizeMode="contain" onError={() => setFailed(photo.digest!)} />
      : <View style={s.center}>
        <Text accessibilityLiveRegion="polite" style={s.text}>{t(error ? 'photo.unavailable' : 'photo.waiting')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('error.retry')}
          style={({ pressed }) => [s.retry, pressed && s.pressed]}
          onPress={() => {
            setFailed(undefined);
            setRetry(n => n + 1);
            if (secret) (require('../sync') as typeof import('../sync')).resyncNow(secret);
          }}>
          <Text style={s.text}>{t('error.retry')}</Text>
        </Pressable>
      </View>}
      {secret && photo.data && !photo.depositedAt ? <Text style={s.pending}>{t('photo.uploading')}</Text> : null}
    </SafeAreaView>
  </Modal>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0B0B0C' },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.s5, paddingVertical: space.s3 },
  title: { ...ty.md, flex: 1, fontFamily: fontFamily.sansSemibold, color: 'white' },
  icon: { width: target.android, height: target.android, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  image: { flex: 1, width: '100%' },
  center: { flex: 1, padding: space.s6, justifyContent: 'center', alignItems: 'center', gap: space.s5 },
  text: { ...ty.base, color: 'white', textAlign: 'center' },
  pending: { ...ty.sm, textAlign: 'center', padding: space.s4, color: 'white' },
  retry: { minHeight: target.android, justifyContent: 'center', paddingHorizontal: space.s5,
    borderRadius: radius.md, borderWidth: 1, borderColor: 'white' },
});
