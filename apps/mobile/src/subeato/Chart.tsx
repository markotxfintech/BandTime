import { Pressable, StyleSheet, Text, View } from 'react-native';
import { barSegments, Cursor, SECTION_LABELS, Song } from './model';
import { C } from './theme';

type Props = {
  song: Song;
  transpose?: number;
  scale?: number;
  barsPerRow?: number;
  cursor?: Cursor | null;
  onSelectBar?: (c: Cursor) => void;
  onCycleRepeat?: (s: number) => void;
};

/** Song chart: sections → rows → proportional bar blocks. */
export function Chart({ song, transpose = 0, scale = 1, barsPerRow = 4, cursor, onSelectBar, onCycleRepeat }: Props) {
  const barH = 52 * scale;
  const font = 18 * scale;
  return (
    <View style={{ gap: 14 * scale }}>
      {song.sections.map((sec, s) => (
        <View key={sec.id} style={styles.section}>
          <Pressable onPress={() => onCycleRepeat?.(s)} hitSlop={8} style={styles.secHeader}>
            <Text style={[styles.secLabel, { fontSize: 13 * scale }]}>{SECTION_LABELS[sec.type]}</Text>
            <Text style={[styles.repeat, { fontSize: 13 * scale }]}>x{sec.repeat}</Text>
          </Pressable>
          {sec.rows.map((row, r) => (
            <View key={r} style={styles.row}>
              {row.map((bar, b) => {
                const selected = !!cursor && cursor.s === s && cursor.r === r && cursor.b === b;
                const segs = barSegments(bar, song, transpose);
                return (
                  <Pressable
                    key={b}
                    onPress={() => onSelectBar?.({ s, r, b })}
                    style={[styles.barWrap, { width: `${100 / barsPerRow}%`, height: barH + 6 }]}
                  >
                    <View style={[styles.bar, selected && styles.barSelected]}>
                      {segs.map((seg, i) => (
                        <View
                          key={i}
                          style={[styles.seg, { flex: seg.weight }, i > 0 && styles.segDivider]}
                        >
                          <Text
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            style={[styles.chord, { fontSize: font }, seg.label === '%' && styles.repeatMark]}
                          >
                            {seg.label}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { borderLeftWidth: 3, borderLeftColor: C.blue, paddingLeft: 8 },
  secHeader: { flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 4 },
  secLabel: { color: C.blue, fontWeight: '700', letterSpacing: 0.5 },
  repeat: { color: C.muted, fontWeight: '600' },
  row: { flexDirection: 'row', flexWrap: 'wrap' },
  barWrap: { padding: 3 },
  bar: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 6,
    overflow: 'hidden',
  },
  barSelected: { borderColor: C.amber, borderWidth: 2 },
  seg: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 2 },
  segDivider: { borderLeftWidth: 1, borderLeftColor: C.amber + '66' },
  chord: { color: C.text, fontWeight: '700' },
  repeatMark: { color: C.muted },
});
