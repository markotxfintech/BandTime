import { useKeepAwake } from 'expo-keep-awake';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Chart } from '../Chart';
import { Song, songToText } from '../model';
import { exportPdf } from '../pdf';
import { C } from '../theme';

type Props = { song: Song; onChange: (s: Song) => void; onClose: () => void };

const Btn = ({ label, onPress, color, dim }: { label: string; onPress: () => void; color?: string; dim?: boolean }) => (
  <Pressable
    onPress={onPress}
    disabled={dim}
    hitSlop={6}
    style={({ pressed }) => [styles.btn, (pressed || dim) && { opacity: 0.35 }]}
  >
    <Text style={[styles.btnText, color ? { color } : null]}>{label}</Text>
  </Pressable>
);

export function Stage({ song, onChange, onClose }: Props) {
  useKeepAwake();
  const [scale, setScale] = useState(1.4);
  const { width, height } = useWindowDimensions();
  const barsPerRow = width > height || width > 700 ? 8 : 4;
  const t = song.transposeOffset;
  const roman = song.display === 'roman';

  const share = () =>
    Alert.alert('Izvezi', song.title, [
      {
        text: 'PDF (A4)',
        onPress: () => exportPdf(song).catch((e) => Alert.alert('PDF nije uspeo', String(e?.message ?? e))),
      },
      { text: 'Tekst', onPress: () => Share.share({ message: songToText(song) }) },
      { text: 'Otkaži', style: 'cancel' },
    ]);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.controls}>
        <Btn label="✕" onPress={onClose} />
        <View style={styles.group}>
          <Btn label="−1" dim={roman} onPress={() => onChange({ ...song, transposeOffset: t - 1 })} />
          <Text style={styles.value}>{t > 0 ? `+${t}` : t}</Text>
          <Btn label="+1" dim={roman} onPress={() => onChange({ ...song, transposeOffset: t + 1 })} />
        </View>
        <View style={styles.group}>
          <Btn label="A−" onPress={() => setScale((s) => Math.max(0.8, s - 0.2))} />
          <Btn label="A+" onPress={() => setScale((s) => Math.min(3, s + 0.2))} />
        </View>
        <Btn
          label={song.notation}
          color={C.blue}
          dim={roman}
          onPress={() => onChange({ ...song, notation: song.notation === 'EU' ? 'US' : 'EU' })}
        />
        {/* Nashville: chords as degrees I–VII, independent of key/transposition. */}
        <Btn
          label="I–V"
          color={roman ? C.amber : C.muted}
          onPress={() => onChange({ ...song, display: roman ? 'abc' : 'roman' })}
        />
        <Btn label="⇪" onPress={share} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 80 }}>
        <Text style={[styles.title, { fontSize: 20 * scale }]}>{song.title}</Text>
        <Chart song={song} transpose={t} scale={scale} barsPerRow={barsPerRow} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  group: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  btn: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: 6, backgroundColor: C.surface },
  btnText: { color: C.text, fontSize: 17, fontWeight: '700' },
  value: { color: C.amber, fontWeight: '800', minWidth: 28, textAlign: 'center', fontSize: 16 },
  title: { color: C.text, fontWeight: '800', marginBottom: 12 },
});
