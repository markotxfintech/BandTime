// BandTime Phase 4 Edge Function: sync-rehearsal-studios
// Quarterly OpenStreetMap (ODbL-compliant) sync worker that idempotently upserts
// public rehearsal studios into public.rehearsal_studios without overwriting community rows.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const syncSecret = Deno.env.get('BANDTIME_STUDIO_SYNC_SECRET');

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Missing Supabase server configuration' }), {
      status: 500,
    });
  }

  if (syncSecret && req.headers.get('x-bandtime-secret') !== syncSecret) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    countryRegion?: string;
    city?: string;
    bbox?: [number, number, number, number]; // [south, west, north, east]
  };

  const countryRegion = body.countryRegion?.trim() || 'Serbia';
  const city = body.city?.trim() || 'Belgrade';
  const bbox = body.bbox ?? [44.72, 20.32, 44.88, 20.56];

  const overpassQuery = `
    [out:json][timeout:25];
    (
      node["amenity"="rehearsal_studio"](${bbox.join(',')});
      way["amenity"="rehearsal_studio"](${bbox.join(',')});
      node["studio"="audio"](${bbox.join(',')});
      way["studio"="audio"](${bbox.join(',')});
    );
    out center tags;
  `;

  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(overpassQuery)}`,
  });

  if (!res.ok) {
    return new Response(JSON.stringify({ error: `Overpass API error: ${res.status}` }), {
      status: 502,
    });
  }

  const payload = (await res.json()) as { elements?: OsmElement[] };
  const elements = payload.elements ?? [];
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const nowIso = new Date().toISOString();
  const rows = elements
    .filter((el) => el.tags?.name)
    .map((el) => {
      const tags = el.tags ?? {};
      const lat = el.lat ?? el.center?.lat ?? null;
      const lon = el.lon ?? el.center?.lon ?? null;
      const addressParts = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
      return {
        source: 'osm',
        external_id: `${el.type}/${el.id}`,
        status: 'active',
        name: tags.name.slice(0, 160),
        country_region: tags['addr:country'] || countryRegion,
        city: tags['addr:city'] || city,
        neighborhood: tags['addr:suburb'] || tags['addr:quarter'] || null,
        address: addressParts || null,
        latitude: lat,
        longitude: lon,
        map_url:
          lat !== null && lon !== null
            ? `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`
            : null,
        phone: tags.phone || tags['contact:phone'] || null,
        website_url: tags.website?.startsWith('http') ? tags.website : null,
        opening_hours: tags.opening_hours || null,
        last_synced_at: nowIso,
      };
    });

  if (rows.length > 0) {
    const { error } = await admin.from('rehearsal_studios').upsert(rows, {
      onConflict: 'source,external_id',
    });
    if (error) {
      return new Response(JSON.stringify({ error: error.message }), { status: 500 });
    }
  }

  return new Response(JSON.stringify({ synced: rows.length, countryRegion, city }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
