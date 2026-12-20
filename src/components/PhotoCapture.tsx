import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions, type PictureRef } from 'expo-camera';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import util from 'tweetnacl-util';
import { PHOTO_BYTES, PHOTO_EDGE, photoUri, validJpeg } from '../data/photo';
import { t } from '../i18n';
import { space, radius, target, type as ty, fontFamily } from '../theme';

// Start with the oriented bitmap instead of writing an original to disk.
// Every preview is the exact JPEG that will be saved and shared.
export async function compressPhoto(picture: PictureRef): Promise<string> {
  try {
    for (const [edge, quality] of [[PHOTO_EDGE, 0.8], [PHOTO_EDGE, 0.6], [800, 0.58], [640, 0.5], [480, 0.4]]) {
      const context = ImageManipulator.manipulate(picture);
      try {
        if (Math.max(picture.width, picture.height) > edge) {
          context.resize(picture.width > picture.height ? { width: edge } : { height: edge });
        }
        const image = await context.renderAsync();
        try {
          const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: quality, base64: true });
          const file = new File(result.uri);
          if (file.exists) file.delete();
          const data = result.base64;
          if (data && data.length <= 4 * Math.ceil(PHOTO_BYTES / 3) && validJpeg(util.decodeBase64(data))) return data;
        } finally { image.release(); }
      } finally { context.release(); }
    }
    throw new Error('Photo could not be compressed');
  } finally { picture.release(); }
}

type Props = { onCancel: () => void; onUse: (data: string) => void };

export function PhotoCapture({ onCancel, onUse }: Props) {
  const [permission, ask, check] = useCameraPermissions();
  const requested = useRef(false);
  const camera = useRef<CameraView>(null);
  const taking = useRef(false);
  const [active, setActive] = useState(true);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [preview, setPreview] = useState<string>();

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain && !requested.current) {
      requested.current = true;
      void ask().catch(() => setFailed(true));
    }
  }, [permission, ask]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      setActive(state === 'active');
      if (state === 'active') void check().catch(() => setFailed(true));
      else setReady(false);
    });
    return () => listener.remove();
  }, [check]);

  const capture = async () => {
    if (!ready || !camera.current || taking.current) return;
    taking.current = true;
    setBusy(true);
    try {
      const picture = await camera.current.takePictureAsync({ pictureRef: true, exif: false });
      setPreview(await compressPhoto(picture));
    } catch { setFailed(true); }
    finally { setReady(false); setBusy(false); taking.current = false; }
  };

  const action = (label: string, press: () => void, primary = false) => (
    <Pressable onPress={press} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [s.action, primary && s.primary, pressed && s.pressed]}>
      <Text style={[s.text, primary && s.primaryText]}>{label}</Text>
    </Pressable>
  );

  return <SafeAreaView style={s.screen}>
    <View style={s.top}>
      <Text style={s.title} accessibilityRole="header">{preview ? t('photo.preview') : t('photo.take')}</Text>
      {action(t('common.cancel'), onCancel)}
    </View>
    {preview ? <>
      <Image style={s.fill} source={{ uri: photoUri(preview) }} resizeMode="contain" accessibilityLabel={t('photo.preview')}
        onError={() => { setPreview(undefined); setFailed(true); }} />
      <View style={s.actions}>
        {action(t('photo.retake'), () => setPreview(undefined))}
        {action(t('photo.use'), () => onUse(preview), true)}
      </View>
    </> : failed ? <View style={s.center}>
      <Text style={s.text} accessibilityRole="alert">{t('photo.failed')}</Text>
      {action(t('error.retry'), () => setFailed(false), true)}
    </View> : !permission ? <ActivityIndicator style={s.fill} color="white" /> :
      !permission.granted ? <View style={s.center}>
        <Text style={s.text}>{t('photo.permission')}</Text>
        {permission.canAskAgain
          ? action(t('error.retry'), () => { void ask().catch(() => setFailed(true)); }, true)
          : action(t('settings.title'), () => { void Linking.openSettings().catch(() => setFailed(true)); }, true)}
      </View> : <>
        <View style={s.center}>
          {/* Switching to the preview mid-shutter could leave Expo's white overlay on the Android window. */}
          {active && <CameraView style={s.camera} facing="back" pictureSize="1280x960" animateShutter={false}
            ref={camera} onCameraReady={() => setReady(true)} onMountError={() => setFailed(true)} />}
        </View>
        <View style={s.actions}>
          <Pressable disabled={!ready || busy} accessibilityRole="button" accessibilityLabel={t('photo.take')}
            accessibilityState={{ disabled: !ready || busy, busy }}
            style={({ pressed }) => [s.shutter, pressed && s.pressed]} onPress={capture}>
            {busy || !ready ? <ActivityIndicator color="white" /> : <View style={s.disc} />}
          </Pressable>
        </View>
      </>}
  </SafeAreaView>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0B0B0C' },
  fill: { flex: 1, width: '100%' },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.s5, paddingVertical: space.s3 },
  title: { ...ty.md, flex: 1, color: 'white', fontFamily: fontFamily.sansSemibold },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.s5, overflow: 'hidden' },
  camera: { width: '100%', aspectRatio: 3 / 4, maxHeight: '100%' },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: space.s6, gap: space.s5 },
  action: { minHeight: target.android, paddingHorizontal: space.s5, justifyContent: 'center', flexShrink: 1, borderRadius: radius.md },
  text: { ...ty.base, color: 'white', fontFamily: fontFamily.sansSemibold, textAlign: 'center' },
  primary: { backgroundColor: 'white' },
  primaryText: { color: '#0B0B0C' },
  pressed: { opacity: 0.6 },
  shutter: { alignItems: 'center', justifyContent: 'center', width: 76, height: 76, borderRadius: 38, borderWidth: 3, borderColor: 'white' },
  disc: { width: 62, height: 62, borderRadius: 31, backgroundColor: 'white' },
});
