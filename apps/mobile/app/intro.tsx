import React, { useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowRight, Check } from 'lucide-react-native';
import {
  BandEventIcon,
  BandFileIcon,
  BandInstrumentIcon,
  BandMegaphoneIcon,
  BandReminderIcon,
  BandSongIcon,
} from '@/components/BandTimeIcons';
import {
  INTRO_SLIDES,
  type IntroIconKey,
  type IntroSlide,
} from '@/lib/intro';
import { setIntroHidden } from '@/lib/introStorage';
import { useBandContext, useI18n } from '@/providers/AppProviders';
import { primitives, radii, spacing } from '@/theme/tokens';

function SlideIcon({ icon, color }: { icon: IntroIconKey; color: string }) {
  switch (icon) {
    case 'event':
      return <BandEventIcon size={44} color={color} />;
    case 'poll':
      return <BandReminderIcon size={44} color={color} />;
    case 'setlist':
      return <BandSongIcon size={44} color={color} />;
    case 'equipment':
      return <BandInstrumentIcon size={44} color={color} />;
    case 'files':
      return <BandFileIcon size={44} color={color} />;
    case 'messages':
      return <BandMegaphoneIcon size={44} color={color} />;
  }
}

export default function AppIntroScreen() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useBandContext();
  const { language, tr } = useI18n();
  const listRef = useRef<FlatList<IntroSlide>>(null);

  const slides: ReadonlyArray<IntroSlide> =
    language === 'sr'
      ? INTRO_SLIDES.map((s) => {
          if (s.id === 'events') {
            return {
              ...s,
              eyebrow: '01 • RASPORED',
              headline: 'Događaji i kalendar',
              body: 'Kreiraj probe, svirke i višednevna putovanja jednim dodirom. Svaki bend ostaje odvojen, dok tvoj lični kalendar privatno upozorava na preklapanja.',
              actionLabel: 'Napravi događaj',
            };
          }
          if (s.id === 'polls') {
            return {
              ...s,
              eyebrow: '02 • GLASANJE',
              headline: 'Glasanje za termine',
              body: 'Zaboravi na beskrajne grupne poruke. Predloži jedan ili više termina, označi obavezne članove i potvrdi pobednički termin jednim dodirom.',
              actionLabel: 'Otvori glasanja',
            };
          }
          if (s.id === 'setlists') {
            return {
              ...s,
              eyebrow: '03 • REPERTOAR',
              headline: 'Setliste i pesme',
              body: 'Čuvaj sve pesme sa tonalitetima, tempom i beleškama. Prevuci za promenu redosleda, prati trajanje i uključi Live Stage režim na svirci.',
              actionLabel: 'Otvori setliste',
            };
          }
          if (s.id === 'equipment') {
            return {
              ...s,
              eyebrow: '04 • OPREMA I PDF',
              headline: 'Oprema i instrumenti',
              body: 'Vodi evidenciju lične opreme i opreme benda sa serijskim brojevima, težinom i vrednošću. Poveži spisak opreme sa svirkom i izvezi PDF spreman za štampu, za jednu stavku ili ceo set.',
              actionLabel: 'Otvori opremu',
            };
          }
          if (s.id === 'files') {
            return {
              ...s,
              eyebrow: '05 • BIBLIOTEKA',
              headline: 'Fajlovi i dokumenta',
              body: 'Čuvaj stejdž plotove, rajdere, slike, audio i video fajlove i priloži ih uz događaje. Lična dokumenta čuvaj bezbedno u svom trezoru.',
              actionLabel: 'Otvori fajlove',
            };
          }
          return {
            ...s,
            eyebrow: '06 • KOMUNIKACIJA',
            headline: 'Tabla benda i poruke',
            body: 'Drži zvanična obaveštenja admina, satnice i razgovore o svirkama odvojeno od svakodnevnog ćaskanja da važne vesti nikad ne promaknu.',
            actionLabel: 'Otvori poruke',
          };
        })
      : INTRO_SLIDES;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [doNotOpenNextTime, setDoNotOpenNextTime] = useState(true);

  const activeSlide = slides[currentIndex] ?? slides[0]!;
  const isLastSlide = currentIndex === slides.length - 1;
  const isLightBg = activeSlide.inkColor === primitives.neutral950;

  const persistPreference = async (forceHide?: boolean) => {
    if (!user?.id) return;
    const shouldHide = forceHide !== undefined ? forceHide : doNotOpenNextTime;
    await setIntroHidden(user.id, shouldHide);
  };

  const handleClose = async (forceHide?: boolean) => {
    await persistPreference(forceHide);
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const handleOpenFeature = async (slide: IntroSlide) => {
    await persistPreference(doNotOpenNextTime);
    router.replace(slide.route);
  };

  const handleNext = () => {
    if (isLastSlide) {
      void handleClose(doNotOpenNextTime);
      return;
    }
    const nextIdx = currentIndex + 1;
    listRef.current?.scrollToIndex({ index: nextIdx, animated: true });
    setCurrentIndex(nextIdx);
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width <= 0) return;
    const idx = Math.round(e.nativeEvent.contentOffset.x / width);
    const clamped = Math.max(0, Math.min(INTRO_SLIDES.length - 1, idx));
    if (clamped !== currentIndex) {
      setCurrentIndex(clamped);
    }
  };

  return (
    <View style={[styles.safe, { backgroundColor: activeSlide.bgColor }]}>
      <StatusBar style={isLightBg ? 'dark' : 'light'} />

      {/* Full-bleed edge-to-edge paged slides (top notch to bottom home indicator) */}
      <FlatList
        ref={listRef}
        data={slides}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onMomentumScrollEnd={handleScroll}
        getItemLayout={(_data, index) => ({
          length: width,
          offset: width * index,
          index,
        })}
        renderItem={({ item }) => (
          <View
            style={[
              styles.slide,
              {
                width,
                backgroundColor: item.bgColor,
                paddingTop: insets.top + 72,
                paddingBottom: insets.bottom + 148,
              },
            ]}
          >
            <View style={styles.slideInner}>
              <View style={[styles.iconWrap, { backgroundColor: item.chipBg }]}>
                <SlideIcon icon={item.icon} color={item.accentColor} />
              </View>

              <Text style={[styles.eyebrow, { color: item.mutedInkColor }]}>
                {item.eyebrow}
              </Text>

              {/* Headline linked directly to the app feature */}
              <Pressable
                onPress={() => void handleOpenFeature(item)}
                style={styles.headlineTrigger}
              >
                <Text style={[styles.headline, { color: item.inkColor }]}>
                  {item.headline}
                </Text>
                <View style={[styles.featureLinkPill, { backgroundColor: item.chipBg }]}>
                  <Text style={[styles.featureLinkText, { color: item.inkColor }]}>
                    {item.actionLabel}
                  </Text>
                  <ArrowRight size={15} color={item.inkColor} />
                </View>
              </Pressable>

              <Text style={[styles.body, { color: item.mutedInkColor }]}>
                {item.body}
              </Text>
            </View>
          </View>
        )}
      />

      {/* Floating Minimal Top Bar */}
      <View
        pointerEvents="box-none"
        style={[styles.topBar, { paddingTop: insets.top + 12 }]}
      >
        <Text style={[styles.stepCounter, { color: activeSlide.mutedInkColor }]}>
          {currentIndex + 1} / {INTRO_SLIDES.length}
        </Text>
        <Pressable
          onPress={() => void handleClose(true)}
          hitSlop={12}
          style={[styles.skipBtn, { backgroundColor: activeSlide.chipBg }]}
        >
          <Text style={[styles.skipText, { color: activeSlide.inkColor }]}>{tr('Skip', 'Preskoči')}</Text>
        </Pressable>
      </View>

      {/* Floating Bottom Controls */}
      <View
        pointerEvents="box-none"
        style={[styles.footer, { paddingBottom: insets.bottom + 20 }]}
      >
        {isLastSlide ? (
          <Pressable
            onPress={() => setDoNotOpenNextTime((prev) => !prev)}
            style={[styles.checkboxRow, { backgroundColor: activeSlide.chipBg }]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: doNotOpenNextTime }}
          >
            <View
              style={[
                styles.checkboxBox,
                {
                  borderColor: activeSlide.inkColor,
                  backgroundColor: doNotOpenNextTime ? activeSlide.inkColor : 'transparent',
                },
              ]}
            >
              {doNotOpenNextTime ? (
                <Check size={14} color={activeSlide.bgColor} strokeWidth={3} />
              ) : null}
            </View>
            <Text style={[styles.checkboxLabel, { color: activeSlide.inkColor }]}>
              {tr('Do not open next time', 'Ne otvaraj sledeći put')}
            </Text>
          </Pressable>
        ) : null}

        <View style={styles.navRow}>
          {/* Dot Indicators */}
          <View style={styles.dotsRow}>
            {INTRO_SLIDES.map((s, idx) => {
              const active = idx === currentIndex;
              return (
                <Pressable
                  key={s.id}
                  hitSlop={8}
                  onPress={() => {
                    listRef.current?.scrollToIndex({ index: idx, animated: true });
                    setCurrentIndex(idx);
                  }}
                  style={[
                    styles.dot,
                    {
                      width: active ? 22 : 8,
                      backgroundColor: active
                        ? activeSlide.inkColor
                        : activeSlide.mutedInkColor,
                      opacity: active ? 1 : 0.4,
                    },
                  ]}
                />
              );
            })}
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleNext}
            style={[
              styles.nextBtn,
              {
                backgroundColor: activeSlide.inkColor,
              },
            ]}
          >
            <Text style={[styles.nextBtnText, { color: activeSlide.bgColor }]}>
              {isLastSlide ? 'Get started' : 'Next'}
            </Text>
            <ArrowRight size={16} color={activeSlide.bgColor} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingBottom: 8,
  },
  stepCounter: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  skipBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.full,
  },
  skipText: {
    fontSize: 13,
    fontWeight: '800',
  },
  slide: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  slideInner: {
    gap: 16,
    maxWidth: 420,
  },
  iconWrap: {
    width: 82,
    height: 82,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  headlineTrigger: {
    alignItems: 'flex-start',
    gap: 10,
  },
  headline: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.8,
    lineHeight: 38,
  },
  featureLinkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.full,
  },
  featureLinkText: {
    fontSize: 13,
    fontWeight: '800',
  },
  body: {
    fontSize: 16,
    fontWeight: '500',
    lineHeight: 25,
    marginTop: 4,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.xl,
    paddingTop: 10,
    gap: 14,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radii.md,
    alignSelf: 'flex-start',
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    height: 8,
    borderRadius: 999,
  },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: radii.full,
  },
  nextBtnText: {
    fontSize: 15,
    fontWeight: '800',
  },
});
