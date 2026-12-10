import * as SecureStore from 'expo-secure-store';

function storageKey(userId: string): string {
  const safeId = userId.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `bandtime.archived_chats.${safeId}`;
}

export async function getArchivedEventConvIds(userId: string): Promise<string[]> {
  try {
    const raw = await SecureStore.getItemAsync(storageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function setArchivedEventConvIds(userId: string, ids: string[]): Promise<void> {
  try {
    const unique = Array.from(new Set(ids));
    if (unique.length === 0) {
      await SecureStore.deleteItemAsync(storageKey(userId));
    } else {
      await SecureStore.setItemAsync(storageKey(userId), JSON.stringify(unique));
    }
  } catch {
    // Non-fatal on unavailable keystore
  }
}
