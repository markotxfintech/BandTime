// BandTime Phase 3 Edge Function: dispatch-push
// Claims pending push deliveries via FOR UPDATE SKIP LOCKED, strips private fields,
// batches up to 100 messages to Expo Push API, and deactivates invalid tokens.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

interface ClaimedDelivery {
  delivery_id: string;
  notification_id: string;
  user_id: string;
  priority: 'high' | 'normal';
  category: string;
  title: string;
  body: string;
  deep_link: string | null;
  expo_push_tokens: string[];
}

interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  priority: 'high' | 'default';
  sound: 'default' | null;
  badge: number;
  data: {
    notificationId: string;
    category: string;
    deepLink: string | null;
  };
}

const FORBIDDEN_PUSH_FIELDS = ['email', 'phone', 'address', 'serial_number', 'purchase_price', 'other_band_name'];

export function sanitizePushPayload(
  delivery: ClaimedDelivery,
  token: string,
  badgeCount = 1
): ExpoPushMessage {
  const safeTitle = delivery.title.slice(0, 120);
  const safeBody = delivery.body.slice(0, 240);
  const payload: ExpoPushMessage = {
    to: token,
    title: safeTitle,
    body: safeBody,
    priority: delivery.priority === 'high' ? 'high' : 'default',
    sound: 'default',
    badge: Math.max(1, badgeCount),
    data: {
      notificationId: delivery.notification_id,
      category: delivery.category,
      deepLink: delivery.deep_link,
    },
  };

  for (const key of FORBIDDEN_PUSH_FIELDS) {
    if (key in (payload.data as Record<string, unknown>)) {
      delete (payload.data as Record<string, unknown>)[key];
    }
  }
  return payload;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const internalSecret = Deno.env.get('BANDTIME_DISPATCH_SECRET');

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Missing Supabase server configuration' }), { status: 500 });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Authorize either internal cron secret OR a valid signed-in BandTime user JWT
  const hasSecret = Boolean(internalSecret && req.headers.get('x-bandtime-secret') === internalSecret);
  if (!hasSecret) {
    const authHeader = req.headers.get('authorization') ?? '';
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!jwt) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    }
    const { data: userData, error: authErr } = await admin.auth.getUser(jwt);
    if (authErr || !userData?.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    }
  }

  const { data: claimed, error: claimErr } = await admin.rpc('claim_pending_push_deliveries', {
    p_limit: 100,
  });

  if (claimErr) {
    return new Response(JSON.stringify({ error: claimErr.message }), { status: 500 });
  }

  const rows = (claimed ?? []) as ClaimedDelivery[];
  if (rows.length === 0) {
    return new Response(JSON.stringify({ dispatched: 0, skipped: 0 }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Compute unread notification badge count per recipient for the app icon badge
  const uniqueUserIds = Array.from(new Set(rows.map((r) => r.user_id)));
  const badgeByUser = new Map<string, number>();
  if (uniqueUserIds.length > 0) {
    const { data: unreadRows } = await admin
      .from('notifications')
      .select('user_id')
      .in('user_id', uniqueUserIds)
      .is('read_at', null);
    for (const u of (unreadRows ?? []) as Array<{ user_id: string }>) {
      badgeByUser.set(u.user_id, (badgeByUser.get(u.user_id) ?? 0) + 1);
    }
  }

  const messages: Array<{ deliveryId: string; token: string; msg: ExpoPushMessage }> = [];
  let skipped = 0;

  for (const row of rows) {
    if (!row.expo_push_tokens || row.expo_push_tokens.length === 0) {
      await admin
        .from('notification_deliveries')
        .update({ status: 'skipped', error_message: 'No active device tokens' })
        .eq('id', row.delivery_id);
      skipped++;
      continue;
    }

    const userBadge = badgeByUser.get(row.user_id) ?? 1;
    for (const token of row.expo_push_tokens) {
      messages.push({
        deliveryId: row.delivery_id,
        token,
        msg: sanitizePushPayload(row, token, userBadge),
      });
    }
  }

  if (messages.length === 0) {
    return new Response(JSON.stringify({ dispatched: 0, skipped }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let dispatched = 0;
  try {
    const expoRes = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages.map((m) => m.msg)),
    });

    const json = (await expoRes.json()) as {
      data?: Array<{ status: 'ok' | 'error'; id?: string; message?: string; details?: { error?: string } }>;
    };
    const tickets = json.data ?? [];
    const nowIso = new Date().toISOString();
    const retryAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    await Promise.all(
      messages.map(async (entry, i) => {
        const ticket = tickets[i];
        if (ticket?.status === 'ok') {
          dispatched++;
          await admin
            .from('notification_deliveries')
            .update({
              status: 'sent',
              expo_ticket_id: ticket.id ?? null,
              sent_at: nowIso,
              error_message: null,
            })
            .eq('id', entry.deliveryId);
        } else {
          if (ticket?.details?.error === 'DeviceNotRegistered') {
            await admin
              .from('device_tokens')
              .update({ is_active: false })
              .eq('expo_push_token', entry.token);
          }
          await admin
            .from('notification_deliveries')
            .update({
              status: 'failed',
              error_message: ticket?.message ?? 'Expo push delivery failed',
              next_retry_at: retryAt,
            })
            .eq('id', entry.deliveryId);
        }
      })
    );
  } catch (err) {
    const retryAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    for (const row of rows) {
      await admin
        .from('notification_deliveries')
        .update({
          status: 'failed',
          error_message: err instanceof Error ? err.message : 'Network error',
          next_retry_at: retryAt,
        })
        .eq('id', row.delivery_id);
    }
    return new Response(JSON.stringify({ error: 'Push dispatch failed; queued for retry' }), {
      status: 502,
    });
  }

  return new Response(JSON.stringify({ dispatched, skipped }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
