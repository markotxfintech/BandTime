import { hapticLight, hapticMedium } from './haptics';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Acc, isBlack, noteName, romanName, Notation, QUALITIES, SECTION_TYPES, SectionType } from './model';
import { C } from './theme';

export type PadAction =
  | { kind: 'tone'; root: number }
  | { kind: 'enharmonic' }
  | { kind: 'quality'; q: string }
  | { kind: 'slash' }
  | { kind: 'dot' }
  | { kind: 'bar' }
  | { kind: 'repeat' }
  | { kind: 'row' }
  | { kind: 'back' }
  | { kind: 'section'; type: SectionType }
  | { kind: 'flip' };

type Props = {
  notation: Notation;
  acc: Acc | null; // key's preferred spelling for black keys
  roman: boolean; // label keys as degrees I–VII starting from the tonic
  tonic: number;
  flipped: boolean; // false: qualities left, tones right
  activeQuality: string | null;
  slashPending: boolean;
  onAction: (a: PadAction) => void;
};

const light = hapticLight;
const medium = hapticMedium;

function Key({
  label,
  onPress,
  heavy,
  active,
  accent,
  flex = 1,
  small,
  sub,
  onLongPress,
  tint,
}: {
  label: string;
  onPress: () => void;
  heavy?: boolean;
  active?: boolean;
  accent?: string;
  flex?: number;
  small?: boolean;
  sub?: string;
  onLongPress?: () => void;
  tint?: string; // colored control key (border + background tint + text)
}) {
  return (
    <Pressable
      // Fire on press-in: feels like a hardware pad, no tap delay.
      onPressIn={() => {
        (heavy ? medium : light)();
        onPress();
      }}
      onLongPress={
        onLongPress &&
        (() => {
          medium();
          onLongPress();
        })
      }
      delayLongPress={320}
      style={({ pressed }) => [
        styles.key,
        { flex },
        tint && { borderColor: tint + 'AA', backgroundColor: tint + '1F' },
        pressed && styles.keyPressed,
        active && { borderColor: accent ?? C.blue, backgroundColor: (accent ?? C.blue) + '22' },
      ]}
    >
      <Text style={[styles.keyText, small && styles.keySmall, (tint ?? accent) ? { color: tint ?? accent } : null]}>{label}</Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </Pressable>
  );
}

const Row = ({ children, mirror, controls }: { children: React.ReactNode; mirror?: boolean; controls?: boolean }) => (
  <View style={[styles.row, mirror && { flexDirection: 'row-reverse' }, controls && styles.controls]}>{children}</View>
);

export function Pad({ notation, acc, roman, tonic, flipped, activeQuality, slashPending, onAction }: Props) {
  const tones = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

  const qualitiesSide = (
    <View style={styles.half}>
      {[0, 3, 6, 9].map((i) => (
        <Row key={i}>
          {[...QUALITIES, '/'].slice(i, i + 3).map((q) =>
            q === '/' ? (
              <Key key={q} label="/ Bas" small active={slashPending} accent={C.blue} onPress={() => onAction({ kind: 'slash' })} />
            ) : (
              <Key key={q} label={q} active={activeQuality === q} accent={C.blue} onPress={() => onAction({ kind: 'quality', q })} />
            ),
          )}
        </Row>
      ))}
      {/* Outer edge = Takt (mirrored when the pad is flipped). */}
      <Row mirror={flipped} controls>
        <Key label="| Takt" heavy tint={C.amber} flex={2} small onPress={() => onAction({ kind: 'bar' })} />
        <Key label="%" tint={C.amber} onPress={() => onAction({ kind: 'repeat' })} />
        <Key label="_" tint={C.amber} onPress={() => onAction({ kind: 'dot' })} />
      </Row>
    </View>
  );

  const tonesSide = (
    <View style={styles.half}>
      {[0, 3, 6, 9].map((i) => (
        <Row key={i}>
          {tones.slice(i, i + 3).map((j) => {
            // Roman mode: key j is the j-th semitone above the tonic (I, bII, II…).
            const root = roman ? tonic + j : j;
            const black = isBlack(j);
            const name = (a: Acc | null) => (roman ? romanName(j, a) : noteName(root, notation, a));
            const label = name(roman ? null : acc);
            return (
              <Key
                key={j}
                label={label}
                small={roman && label.length > 3}
                // Black keys: tap enters the shown spelling, hold flips it (G# ⇄ Ab, bVI ⇄ #V).
                sub={black ? name(label.includes('#') ? 'b' : '#') : undefined}
                onPress={() => onAction({ kind: 'tone', root })}
                onLongPress={black ? () => onAction({ kind: 'enharmonic' }) : undefined}
              />
            );
          })}
        </Row>
      ))}
      <Row mirror={flipped} controls>
        <Key label="↵" tint={C.green} onPress={() => onAction({ kind: 'row' })} />
        <Key label="⌫" tint={C.red} flex={2} onPress={() => onAction({ kind: 'back' })} />
      </Row>
    </View>
  );

  return (
    <View style={styles.pad}>
      <View style={styles.halves}>
        {flipped ? tonesSide : qualitiesSide}
        {flipped ? qualitiesSide : tonesSide}
      </View>
      <View style={styles.sections}>
        <Key label="⇄" small heavy onPress={() => onAction({ kind: 'flip' })} />
        {SECTION_TYPES.map((t) => (
          <Key key={t} label={t} small heavy onPress={() => onAction({ kind: 'section', type: t })} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { flex: 1, gap: 16, paddingHorizontal: 6, paddingTop: 8 },
  halves: { flex: 1, flexDirection: 'row', gap: 10 },
  half: { flex: 1, gap: 5 },
  row: { flex: 1, flexDirection: 'row', gap: 5 },
  controls: { marginTop: 10 },
  sections: { height: 40, flexDirection: 'row', gap: 4 },
  key: {
    backgroundColor: C.surface,
    borderColor: C.border,
    borderWidth: 1,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  keyPressed: { backgroundColor: C.pressed, transform: [{ scale: 0.96 }] },
  keyText: { color: C.text, fontSize: 20, fontWeight: '700' },
  keySmall: { fontSize: 14 },
  sub: { color: C.muted, fontSize: 11, fontWeight: '600', marginTop: 1 },
});
