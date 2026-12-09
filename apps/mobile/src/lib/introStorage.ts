import * as SecureStore from 'expo-secure-store';
import { introStorageKey } from '@/lib/intro';

export async function getIntroHidden(userId: string): Promise<boolean> {
  try {
    const val = await SecureStore.getItemAsync(introStorageKey(userId));
    return val === 'true';
  } catch {
    return false;
  }
}

export async function setIntroHidden(userId: string, hidden: boolean): Promise<void> {
  try {
    if (hidden) {
      await SecureStore.setItemAsync(introStorageKey(userId), 'true');
    } else {
      await SecureStore.deleteItemAsync(introStorageKey(userId));
    }
  } catch {
    // Non-fatal on unavailable keystore
  }
}
