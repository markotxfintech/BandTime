import { useRef, useState } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Chart } from '../Chart';
import { KeyPicker } from '../KeyPicker';
import {
  addBar,
  addDot,
  addRepeatBar,
  addSection,
  addTone,
  backspace,
  Cursor,
  changeKey,
  cycleRepeat,
  flipSpelling,
  keyAcc,
  keyName,
  tonic,
  lastCursor,
  newRow,
  setQuality,
  Song,
} from '../model';
import { Pad, PadAction } from '../Pad';
import { C } from '../theme';
import { hapticSuccess } from '../haptics';

type Props = {
  song: Song;
  flipped: boolean;
  onFlip: () => void;
  onChange: (s: Song) => void;
  onBack: () => void;
  onStage: () => void;
  onSave: () => Promise<void>;
};

const sameCursor = (a: Cursor, b: Cursor) => a.s === b.s && a.r === b.r && a.b === b.b;

export function Editor({ song, flipped, onFlip, onChange, onBack, onStage, onSave }: Props) {
  const [cursor, setCursor] = useState<Cursor>(() => lastCursor(song));
  const [slash, setSlash] = useState(false);
  const [picking, setPicking] = useState(false);
  const [saved, setSaved] = useState(false);

  // Autosave already runs; this is an explicit "save now" with visible confirmation.
  const save = async () => {
    await onSave();
    hapticSuccess();
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };
  const scroll = useRef<ScrollViewInstance>(null);
  const atEnd = sameCursor(cursor, lastCursor(song));

  const bar = song.sections[cursor.s]?.rows[cursor.r]?.[cursor.b];
  const lastChord = bar ? [...bar.tokens].reverse().find((t) => t.type === 'chord') : undefined;
  const activeQuality = lastChord && lastChord.type === 'chord' && lastChord.quality ? lastChord.quality : null;

  const apply = (r: { song: Song; cursor: Cursor }) => {
    onChange(r.song);
    setCursor(r.cursor);
  };

  const onAction = (a: PadAction) => {
    if (a.kind === 'flip') return onFlip();
    if (a.kind === 'slash') return setSlash((v) => !v);
    if (a.kind === 'enharmonic') return apply(flipSpelling(song, cursor));
    if (a.kind !== 'tone') setSlash(false);
    switch (a.kind) {
      case 'tone':
        apply(addTone(song, cursor, a.root, slash));
        setSlash(false);
        break;
      case 'quality':
        apply(setQuality(song, cursor, a.q));
        break;
      case 'dot':
        apply(addDot(song, cursor));
        break;
      case 'bar':
        apply(addBar(song, cursor));
        break;
      case 'repeat':
        apply(addRepeatBar(song, cursor));
        break;
      case 'row':
        apply(newRow(song, cursor));
        break;
      case 'back':
        apply(backspace(song, cursor));
        break;
      case 'section':
        apply(addSection(song, cursor, a.type));
        break;
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={onBack} hitSlop={12}>
          <Text style={styles.headerBtn}>‹</Text>
        </Pressable>
        <TextInput
          value={song.title}
          onChangeText={(title) => onChange({ ...song, title })}
          style={styles.title}
          selectTextOnFocus
          returnKeyType="done"
        />
        <Pressable onPress={() => setPicking(true)} hitSlop={8} style={styles.keyBadge}>
          <Text style={styles.keyBadgeText}>{song.key ? keyName(song.key, song.notation) : '♮'}</Text>
        </Pressable>
        <Pressable onPress={save} hitSlop={8} style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
          <Text style={[styles.iconText, saved && { color: C.green }]}>{saved ? '✓' : '⤓'}</Text>
        </Pressable>
        <Pressable onPress={onStage} hitSlop={8} style={({ pressed }) => [styles.stageBtn, pressed && styles.pressed]}>
          <Text style={styles.stageText}>Stage</Text>
        </Pressable>
      </View>

      <View style={styles.chartArea}>
        <ScrollView
          ref={scroll}
          contentContainerStyle={{ padding: 10, paddingBottom: 40 }}
          onContentSizeChange={() => atEnd && scroll.current?.scrollToEnd({ animated: true })}
        >
          <Chart
            song={song}
            cursor={cursor}
            onSelectBar={(c) => {
              setSlash(false);
              setCursor(c);
            }}
            onCycleRepeat={(s) => onChange(cycleRepeat(song, s))}
          />
        </ScrollView>
        {!atEnd && (
          <Pressable style={styles.toEnd} onPress={() => setCursor(lastCursor(song))}>
            <Text style={styles.toEndText}>Na kraj ⇥</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.padArea}>
        <Pad
          notation={song.notation}
          acc={keyAcc(song.key)}
          roman={song.display === 'roman'}
          tonic={tonic(song)}
          flipped={flipped}
          activeQuality={activeQuality}
          slashPending={slash}
          onAction={onAction}
        />
      </View>
      <KeyPicker
        visible={picking}
        notation={song.notation}
        initial={song.key}
        onCancel={() => setPicking(false)}
        onPick={(key) => {
          setPicking(false);
          onChange(changeKey(song, key));
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, height: 48, gap: 8 },
  iconBtn: {
    width: 38,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: { color: C.text, fontSize: 20, fontWeight: '700' },
  stageBtn: { height: 34, paddingHorizontal: 12, borderRadius: 8, backgroundColor: C.amber, justifyContent: 'center' },
  stageText: { color: C.bg, fontSize: 15, fontWeight: '800' },
  pressed: { opacity: 0.6 },
  headerBtn: { color: C.text, fontSize: 26, fontWeight: '600' },
  title: { flex: 1, color: C.text, fontSize: 17, fontWeight: '600', textAlign: 'center' },
  keyBadge: {
    height: 34,
    minWidth: 42,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 8,
    paddingHorizontal: 8,
  },
  keyBadgeText: { color: C.amber, fontWeight: '800', fontSize: 15 },
  chartArea: { flex: 45 },
  padArea: { flex: 55 },
  toEnd: {
    position: 'absolute',
    right: 12,
    bottom: 10,
    backgroundColor: C.amber,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  toEndText: { color: C.bg, fontWeight: '800' },
});
