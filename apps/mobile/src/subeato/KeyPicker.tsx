import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { keyName, Notation, SongKey } from './model';
import { C } from './theme';

type Props = {
  visible: boolean;
  notation: Notation;
  initial: SongKey | null;
  onPick: (key: SongKey | null) => void;
  onCancel: () => void;
};

/** Bottom sheet: pick tonality (12 roots × dur/mol) or none. */
export function KeyPicker({ visible, notation, initial, onPick, onCancel }: Props) {
  const [minor, setMinor] = useState(initial?.minor ?? false);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel} />
      <View style={styles.sheet}>
        <Text style={styles.title}>Tonalitet</Text>
        <View style={styles.toggle}>
          {[false, true].map((m) => (
            <Pressable key={String(m)} onPress={() => setMinor(m)} style={[styles.tog, minor === m && styles.togOn]}>
              <Text style={[styles.togText, minor === m && { color: C.bg }]}>{m ? 'Mol' : 'Dur'}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.grid}>
          {Array.from({ length: 12 }, (_, root) => {
            const k = { root, minor };
            const on = initial && initial.root === root && initial.minor === minor;
            return (
              <Pressable key={root} onPress={() => onPick(k)} style={[styles.cell, on && styles.cellOn]}>
                <Text style={styles.cellText}>{keyName(k, notation)}</Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable onPress={() => onPick(null)} style={styles.none}>
          <Text style={styles.noneText}>Bez tonaliteta</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000a' },
  sheet: { backgroundColor: C.bg, borderTopWidth: 1, borderColor: C.border, padding: 16, paddingBottom: 40, gap: 14 },
  title: { color: C.text, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  toggle: { flexDirection: 'row', alignSelf: 'center', backgroundColor: C.surface, borderRadius: 10, padding: 3 },
  tog: { paddingHorizontal: 26, paddingVertical: 8, borderRadius: 8 },
  togOn: { backgroundColor: C.amber },
  togText: { color: C.text, fontWeight: '700', fontSize: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: {
    width: '23%',
    flexGrow: 1,
    height: 52,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cellOn: { borderColor: C.amber, borderWidth: 2 },
  cellText: { color: C.text, fontSize: 20, fontWeight: '700' },
  none: { alignItems: 'center', padding: 10 },
  noneText: { color: C.muted, fontSize: 15, fontWeight: '600' },
});
