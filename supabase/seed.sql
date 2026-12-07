-- BandTime Phase 1 — Canonical Multi-Band Test Fixtures (PRD Appendix A)
-- User A: Owner of Band A ("The Velvet Groove"), Member of Band B ("Neon Brass")
-- User B: Admin of Band B only
-- User C: Authenticated user with zero band memberships
-- User D: Owner of Band B (ensures Band B has exactly one active Owner while User B is strictly Admin)

DO $$
DECLARE
  v_user_a uuid := '11111111-1111-4111-8111-111111111111';
  v_user_b uuid := '22222222-2222-4222-8222-222222222222';
  v_user_c uuid := '33333333-3333-4333-8333-333333333333';
  v_user_d uuid := '44444444-4444-4444-8444-444444444444';
  v_band_a uuid := 'aaaa1111-1111-4111-8111-aaaaaaaaaaaa';
  v_band_b uuid := 'bbbb2222-2222-4222-8222-bbbbbbbbbbbb';
  v_pw_hash text := extensions.crypt('BandTimeTest123!', extensions.gen_salt('bf'));
BEGIN
  -- 1. Seed verified auth.users (triggers trg_auth_user_created automatically)
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, confirmation_token, recovery_token, email_change_token_new, email_change,
    phone_change, phone_change_token, email_change_token_current, reauthentication_token,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  VALUES
    (v_user_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'user.a@bandtime.test', v_pw_hash, now(), '', '', '', '', '', '', '', '',
     '{"provider":"email","providers":["email"]}'::jsonb,
     '{"first_name":"Alex","last_name":"Owner","time_zone":"Europe/Belgrade"}'::jsonb, now(), now()),
    (v_user_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'user.b@bandtime.test', v_pw_hash, now(), '', '', '', '', '', '', '', '',
     '{"provider":"email","providers":["email"]}'::jsonb,
     '{"first_name":"Bojana","last_name":"Admin","time_zone":"Europe/Belgrade"}'::jsonb, now(), now()),
    (v_user_c, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'user.c@bandtime.test', v_pw_hash, now(), '', '', '', '', '', '', '', '',
     '{"provider":"email","providers":["email"]}'::jsonb,
     '{"first_name":"Chris","last_name":"Solo","time_zone":"UTC"}'::jsonb, now(), now()),
    (v_user_d, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'user.d@bandtime.test', v_pw_hash, now(), '', '', '', '', '', '', '', '',
     '{"provider":"email","providers":["email"]}'::jsonb,
     '{"first_name":"Danilo","last_name":"BrassOwner","time_zone":"Europe/Belgrade"}'::jsonb, now(), now())
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  SELECT
    u.id,
    u.id,
    u.id::text,
    jsonb_build_object('sub', u.id::text, 'email', u.email),
    'email',
    now(),
    now(),
    now()
  FROM auth.users u
  WHERE u.id IN (v_user_a, v_user_b, v_user_c, v_user_d)
  ON CONFLICT (provider_id, provider) DO NOTHING;

  -- Enrich profiles & private contact fields for column-privacy security testing
  UPDATE public.profiles SET instruments = ARRAY['Bass', 'Synth'], nickname = 'Alex B.' WHERE id = v_user_a;
  UPDATE public.profiles SET instruments = ARRAY['Vocals', 'Keys / Piano'] WHERE id = v_user_b;
  UPDATE public.profiles SET instruments = ARRAY['Drums'] WHERE id = v_user_c;
  UPDATE public.profiles SET instruments = ARRAY['Trumpet'] WHERE id = v_user_d;

  UPDATE public.user_private_contacts
  SET phone = '+381641112222', address = 'Secret Home Street 42, Belgrade', city = 'Belgrade', country = 'Serbia'
  WHERE user_id = v_user_a;

  UPDATE public.user_private_contacts
  SET phone = '+381643334444', address = 'Private Admin Ave 10, Belgrade', city = 'Belgrade', country = 'Serbia'
  WHERE user_id = v_user_b;

  -- 2. Seed Band A (Owned by User A) and Band B (Owned by User D, User B is Admin, User A is Member)
  INSERT INTO public.bands (id, name, color_hex, default_time_zone, genres, home_city, home_country, default_rehearsal_location, created_by)
  VALUES
    (v_band_a, 'The Velvet Groove', '#E9609B', 'Europe/Belgrade', ARRAY['Funk', 'Soul'], 'Belgrade', 'Serbia', 'Studio 5B', v_user_a),
    (v_band_b, 'Neon Brass',        '#46BBCA', 'Europe/Belgrade', ARRAY['Brass', 'Jazz'], 'Belgrade', 'Serbia', 'Groovebox Rooms', v_user_d)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.band_members (band_id, user_id, role, musical_roles, status)
  VALUES
    (v_band_a, v_user_a, 'owner',  ARRAY['Bass', 'Bandleader'], 'active'),
    (v_band_b, v_user_d, 'owner',  ARRAY['Trumpet'], 'active'),
    (v_band_b, v_user_b, 'admin',  ARRAY['Vocals', 'Keys'], 'active'),
    (v_band_b, v_user_a, 'member', ARRAY['Bass'], 'active')
  ON CONFLICT DO NOTHING;

  UPDATE public.user_preferences SET active_band_id = v_band_a WHERE user_id = v_user_a;
  UPDATE public.user_preferences SET active_band_id = v_band_b WHERE user_id = v_user_b;

  -- 3. Phase 2 Seed Fixtures (Upcoming events, private busy block, and open scheduling poll)
  INSERT INTO public.events (
    id, band_id, title, event_type, status, start_at, end_at, time_zone,
    location_name, location_address, description, created_by, confirmed_by, confirmed_at
  )
  VALUES
    (
      'e1111111-1111-4111-8111-111111111111',
      v_band_a,
      'Funk Groove Rehearsal',
      'rehearsal',
      'confirmed',
      now() + interval '3 days' + interval '18 hours',
      now() + interval '3 days' + interval '20 hours',
      'Europe/Belgrade',
      'Studio 5B',
      'Bulevar Mihajla Pupina 12, Belgrade',
      'Tighten horn hits and medley transitions.',
      v_user_a, v_user_a, now()
    ),
    (
      'e2222222-2222-4222-8222-222222222222',
      v_band_b,
      'Brass Section Warmup',
      'rehearsal',
      'confirmed',
      now() + interval '3 days' + interval '19 hours',
      now() + interval '3 days' + interval '21 hours',
      'Europe/Belgrade',
      'Groovebox Rooms',
      'Cara Dusana 44, Belgrade',
      'Overlaps Velvet Groove rehearsal for User A conflict testing.',
      v_user_b, v_user_b, now()
    )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.event_participants (band_id, event_id, user_id, is_required, rsvp_status, invited_by)
  VALUES
    (v_band_a, 'e1111111-1111-4111-8111-111111111111', v_user_a, true, 'going', v_user_a),
    (v_band_b, 'e2222222-2222-4222-8222-222222222222', v_user_d, true, 'going', v_user_b),
    (v_band_b, 'e2222222-2222-4222-8222-222222222222', v_user_b, true, 'going', v_user_b),
    (v_band_b, 'e2222222-2222-4222-8222-222222222222', v_user_a, false, 'no_response', v_user_b)
  ON CONFLICT (event_id, user_id) DO NOTHING;

  INSERT INTO public.personal_events (id, user_id, title, category, start_at, end_at, time_zone, is_busy, notes)
  VALUES (
    'f1111111-1111-4111-8111-111111111111',
    v_user_a,
    'Day job client dinner',
    'work',
    now() + interval '5 days' + interval '18 hours',
    now() + interval '5 days' + interval '20 hours',
    'Europe/Belgrade',
    true,
    'Private calendar block'
  )
  ON CONFLICT (id) DO NOTHING;

  PERFORM public._recalculate_user_conflicts_internal(v_user_a);

  -- 4. Phase 4 Seed Fixtures (Personal serialized bass shared across Bands A & B, Setlist with Medleys, Rehearsal Studios)
  INSERT INTO public.equipment (
    id, ownership_type, owner_user_id, name, category, quantity, brand, model, color,
    weight_kg, condition, storage_location, notes, created_by
  )
  VALUES (
    '91111111-1111-4111-8111-111111111111',
    'personal',
    v_user_a,
    'Fender Jazz Bass American Pro II',
    'instruments',
    1,
    'Fender',
    'Jazz Bass',
    '3-Tone Sunburst',
    4.200,
    'excellent',
    'Home studio rack',
    'Small scuff near bridge strap button',
    v_user_a
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.equipment_private_details (
    equipment_id, serial_number, purchase_date, purchase_price, estimated_value, currency
  )
  VALUES (
    '91111111-1111-4111-8111-111111111111',
    'US23094811',
    '2024-05-12',
    1690.00,
    1450.00,
    'EUR'
  )
  ON CONFLICT (equipment_id) DO NOTHING;

  INSERT INTO public.equipment_band_access (equipment_id, band_id, granted_by, share_serial_number, share_financials, share_invoices)
  VALUES
    ('91111111-1111-4111-8111-111111111111', v_band_a, v_user_a, false, false, false),
    ('91111111-1111-4111-8111-111111111111', v_band_b, v_user_a, false, false, false)
  ON CONFLICT DO NOTHING;

  -- Band A Songs & Setlist (Superstition / Chameleon / Low Rider / Miss You with Medley)
  INSERT INTO public.songs (
    id, band_id, title, artist, version_arrangement, musical_key, duration_seconds,
    tempo_bpm, rehearsal_status, reference_links, created_by
  )
  VALUES
    ('71111111-1111-4111-8111-111111111111', v_band_a, 'Superstition', 'Stevie Wonder', 'Live from Sesame Street', 'Em', 266, 100, 'ready', '[{"platform":"spotify","url":"https://open.spotify.com/track/1h2xVEoJORqrg71HocgqXd"}]'::jsonb, v_user_a),
    ('71111111-1111-4111-8111-111111111112', v_band_a, 'Chameleon', 'Herbie Hancock', 'Head Hunters Groove', 'Bm', 310, 96, 'ready', '[{"platform":"youtube","url":"https://www.youtube.com/watch?v=UbkqE4fpvdI"}]'::jsonb, v_user_a),
    ('71111111-1111-4111-8111-111111111113', v_band_a, 'Low Rider', 'War', 'Extended Horn Out', 'G', 215, 138, 'in_practice', '[{"platform":"tidal","url":"https://tidal.com/browse/track/123456"}]'::jsonb, v_user_a),
    ('71111111-1111-4111-8111-111111111114', v_band_a, 'Miss You', 'The Rolling Stones', 'Live at El Mocambo', 'Am', 288, 110, 'ready', '[]'::jsonb, v_user_a)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.setlists (id, band_id, name, description, setlist_type, created_by, updated_by)
  VALUES (
    '81111111-1111-4111-8111-111111111111',
    v_band_a,
    'Friday Funk Main Set',
    'High-energy club opening set with continuous funk medley.',
    'concert',
    v_user_a,
    v_user_a
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.setlist_items (
    id, band_id, setlist_id, position, item_type, section, song_id,
    is_medley, medley_group_id, medley_name, transition_note, duration_seconds
  )
  VALUES
    ('82111111-1111-4111-8111-111111111111', v_band_a, '81111111-1111-4111-8111-111111111111', 0, 'song', 'main', '71111111-1111-4111-8111-111111111111', true, '83111111-1111-4111-8111-111111111111', 'Funk Opener Medley', 'Segues straight on drum break', 266),
    ('82111111-1111-4111-8111-111111111112', v_band_a, '81111111-1111-4111-8111-111111111111', 1, 'song', 'main', '71111111-1111-4111-8111-111111111112', true, '83111111-1111-4111-8111-111111111111', 'Funk Opener Medley', 'Bass synth lead-in', 310),
    ('82111111-1111-4111-8111-111111111113', v_band_a, '81111111-1111-4111-8111-111111111111', 2, 'song', 'main', '71111111-1111-4111-8111-111111111113', false, NULL, NULL, NULL, 215),
    ('82111111-1111-4111-8111-111111111114', v_band_a, '81111111-1111-4111-8111-111111111111', 3, 'song', 'encore', '71111111-1111-4111-8111-111111111114', false, NULL, NULL, NULL, 288)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.event_setlists (band_id, event_id, setlist_id, sort_order, linked_by)
  VALUES (v_band_a, 'e1111111-1111-4111-8111-111111111111', '81111111-1111-4111-8111-111111111111', 0, v_user_a)
  ON CONFLICT DO NOTHING;

  -- Shared Global Rehearsal Studios Directory (OSM + Community seed)
  INSERT INTO public.rehearsal_studios (
    id, source, external_id, status, name, country_region, city, neighborhood, address,
    phone, website_url, opening_hours, hourly_rate, currency, room_count, backline_notes, parking_notes, last_synced_at
  )
  VALUES
    (
      '61111111-1111-4111-8111-111111111111', 'osm', 'node/900101', 'active',
      'Studio 5B Rehearsal Rooms', 'Serbia', 'Belgrade', 'Novi Beograd',
      'Bulevar Mihajla Pupina 12', '+381 11 555 0101', 'https://studio5b.example',
      'Mon-Sun 10:00-23:00', 18.00, 'EUR', 4,
      'Pearl Masters drums, Ampeg SVT, Fender Twin Reverb, 24ch PA', 'Free courtyard load-in', now()
    ),
    (
      '61111111-1111-4111-8111-111111111112', 'osm', 'node/900102', 'active',
      'Groovebox Rooms Dorcol', 'Serbia', 'Belgrade', 'Dorcol',
      'Cara Dusana 44', '+381 11 555 0202', 'https://groovebox.example',
      'Mon-Sun 12:00-24:00', 15.00, 'EUR', 3,
      'DW Performance kit, Markbass rig, Marshall JCM800, Nord Stage stand', 'Street parking zone 3', now()
    ),
    (
      '61111111-1111-4111-8111-111111111113', 'community', NULL, 'active',
      'Vracar Basement Loft', 'Serbia', 'Belgrade', 'Vracar',
      'Njegoseva 71', '+381 64 555 0303', NULL,
      'Daily 11:00-22:00', 12.00, 'EUR', 2,
      'Yamaha Stage Custom, Roland JC-120, vocal monitors', 'Ground floor ramp access', NULL
    ),
    (
      '61111111-1111-4111-8111-111111111114', 'osm', 'way/900201', 'active',
      'Noisy Rooms Kreuzberg', 'Germany', 'Berlin', 'Kreuzberg',
      'Warschauer Strasse 70', '+49 30 555 0404', 'https://noisyrooms.example',
      'Mon-Sun 10:00-24:00', 22.00, 'EUR', 12,
      'Full pro backline in all 12 rooms, in-house recording available', 'Courtyard loading bay', now()
    )
  ON CONFLICT (id) DO NOTHING;
END $$;
