import * as Linking from 'expo-linking';
import { supabase } from '@/lib/supabase';

export interface ParsedAuthCallback {
  accessToken?: string;
  refreshToken?: string;
  code?: string;
  type?: string;
  errorDescription?: string;
}

const WEB_CONFIRMED_URL = 'https://bandtime.app/confirmed';

/**
 * Generates the HTTPS verification redirect URL that works reliably in every email client
 * (Gmail, Apple Mail, Outlook) and bounces straight back into BandTime:
 * - Always starts with https://bandtime.app/confirmed (matches Supabase https://bandtime.app/**)
 * - Passes ?app_redirect=<native-or-expo-go-url> so /confirmed opens Expo Go in dev
 *   or bandtime://auth-callback in standalone iOS/Android builds.
 */
export function getAuthRedirectUrl(): string {
  const nativeCallback = Linking.createURL('/auth-callback');
  if (nativeCallback.startsWith('exp://') || nativeCallback.startsWith('bandtime://')) {
    return `${WEB_CONFIRMED_URL}?app_redirect=${encodeURIComponent(nativeCallback)}`;
  }
  return WEB_CONFIRMED_URL;
}

/**
 * Extracts Supabase auth params from either the URL fragment (#...) or query string (?...).
 */
export function parseAuthCallbackUrl(url: string): ParsedAuthCallback | null {
  if (!url) return null;

  const hashIdx = url.indexOf('#');
  const queryIdx = url.indexOf('?');

  const params = new URLSearchParams();

  if (queryIdx !== -1) {
    const queryEnd = hashIdx !== -1 && hashIdx > queryIdx ? hashIdx : url.length;
    const queryStr = url.slice(queryIdx + 1, queryEnd);
    new URLSearchParams(queryStr).forEach((v, k) => params.set(k, v));
  }

  if (hashIdx !== -1) {
    const hashStr = url.slice(hashIdx + 1);
    new URLSearchParams(hashStr).forEach((v, k) => params.set(k, v));
  }

  const accessToken = params.get('access_token') ?? undefined;
  const refreshToken = params.get('refresh_token') ?? undefined;
  const code = params.get('code') ?? undefined;
  const type = params.get('type') ?? undefined;
  const errorDescription = params.get('error_description') ?? params.get('error') ?? undefined;

  if (!accessToken && !code && !errorDescription) {
    return null;
  }

  return { accessToken, refreshToken, code, type, errorDescription };
}

export interface AuthCallbackResult {
  handled: boolean;
  type?: string;
  error?: string;
}

/**
 * Consumes a Supabase auth callback URL (signup confirmation, magic link, recovery)
 * and establishes a verified local Supabase session.
 */
export async function consumeAuthCallbackUrl(url: string): Promise<AuthCallbackResult> {
  const parsed = parseAuthCallbackUrl(url);
  if (!parsed) return { handled: false };

  if (parsed.errorDescription) {
    return { handled: true, type: parsed.type, error: parsed.errorDescription };
  }

  if (parsed.accessToken && parsed.refreshToken) {
    const { error } = await supabase.auth.setSession({
      access_token: parsed.accessToken,
      refresh_token: parsed.refreshToken,
    });
    if (error) {
      return { handled: true, type: parsed.type, error: error.message };
    }
    return { handled: true, type: parsed.type };
  }

  if (parsed.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(parsed.code);
    if (error) {
      return { handled: true, type: parsed.type, error: error.message };
    }
    return { handled: true, type: parsed.type };
  }

  return { handled: false };
}
