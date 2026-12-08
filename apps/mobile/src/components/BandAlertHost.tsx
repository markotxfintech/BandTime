import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type AlertButton,
} from 'react-native';
import { ModalBackdrop, modalSurfaceColors } from '@/components/ModalBackdrop';
import { primitives, radii } from '@/theme/tokens';

interface QueuedAlert {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
}

let alertCounter = 0;

/**
 * Global BandTime Alert Modal Host.
 * Replaces low-contrast OS native Alert dialogs with a high-contrast BandTime
 * popup card over a dimmed + frosted-blur backdrop across the entire app.
 */
export function BandAlertHost() {
  const [queue, setQueue] = useState<QueuedAlert[]>([]);

  useEffect(() => {
    const originalAlert = Alert.alert.bind(Alert);

    const patchedAlert: typeof Alert.alert = (title, message, buttons) => {
      const normalizedButtons: AlertButton[] =
        buttons && buttons.length > 0 ? buttons : [{ text: 'OK', style: 'default' }];

      setQueue((prev) => [
        ...prev,
        {
          id: ++alertCounter,
          title: title ?? '',
          message: message ?? undefined,
          buttons: normalizedButtons,
        },
      ]);
    };

    Alert.alert = patchedAlert;

    return () => {
      Alert.alert = originalAlert;
    };
  }, []);

  const current = queue[0] ?? null;

  const dismissCurrent = (onAfter?: AlertButton['onPress']) => {
    setQueue((prev) => prev.slice(1));
    if (onAfter) {
      // Run callback on next tick so the modal dismisses cleanly first
      setTimeout(() => onAfter(), 0);
    }
  };

  if (!current) return null;

  const cancelBtn = current.buttons.find((b) => b.style === 'cancel');
  const hasLongLabel = current.buttons.some((b) => (b.text?.length ?? 0) > 14);
  const useRowLayout = current.buttons.length === 2 && !hasLongLabel;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => dismissCurrent(cancelBtn?.onPress)}
    >
      <ModalBackdrop
        align="center"
        onPress={
          cancelBtn || current.buttons.length === 1
            ? () => dismissCurrent(cancelBtn?.onPress ?? current.buttons[0]?.onPress)
            : undefined
        }
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.dialog,
            {
              backgroundColor: modalSurfaceColors.background,
              borderColor: modalSurfaceColors.border,
            },
          ]}
        >
          {current.title ? <Text style={styles.title}>{current.title}</Text> : null}
          {current.message ? <Text style={styles.message}>{current.message}</Text> : null}

          <View style={useRowLayout ? styles.btnRow : styles.btnStack}>
            {current.buttons.map((btn, idx) => {
              const isDestructive = btn.style === 'destructive';
              const isCancel = btn.style === 'cancel';
              return (
                <TouchableOpacity
                  key={`${current.id}-${idx}`}
                  activeOpacity={0.85}
                  onPress={() => dismissCurrent(btn.onPress)}
                  style={[
                    styles.btn,
                    useRowLayout && { flex: 1 },
                    isDestructive
                      ? styles.btnDestructive
                      : isCancel
                      ? styles.btnCancel
                      : styles.btnPrimary,
                  ]}
                >
                  <Text
                    style={[
                      styles.btnText,
                      isDestructive
                        ? styles.btnTextDestructive
                        : isCancel
                        ? styles.btnTextCancel
                        : styles.btnTextPrimary,
                    ]}
                  >
                    {btn.text || 'OK'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </ModalBackdrop>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dialog: {
    width: '100%',
    maxWidth: 340,
    alignSelf: 'center',
    borderRadius: 24,
    borderWidth: 1.5,
    padding: 22,
    gap: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.55,
    shadowRadius: 28,
    elevation: 24,
  },
  title: {
    color: primitives.white,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  message: {
    color: primitives.neutral100,
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 21,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  btnStack: {
    gap: 10,
    marginTop: 8,
  },
  btn: {
    minHeight: 46,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  btnPrimary: {
    backgroundColor: primitives.cyan400,
  },
  btnCancel: {
    backgroundColor: '#3A3454',
    borderWidth: 1,
    borderColor: primitives.neutral600,
  },
  btnDestructive: {
    backgroundColor: primitives.coral500,
  },
  btnText: {
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  btnTextPrimary: {
    color: primitives.neutral950,
  },
  btnTextCancel: {
    color: primitives.neutral50,
  },
  btnTextDestructive: {
    color: primitives.white,
  },
});
