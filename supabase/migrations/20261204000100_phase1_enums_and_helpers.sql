-- BandTime Phase 1 — Migration 0001: Extensions, Enums & Shared Trigger Utilities
-- Source of truth: DATABASE_SCHEMA.md & ARCHITECTURE.md

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Phase 1 Enums
DO $$ BEGIN
  CREATE TYPE public.band_role AS ENUM ('owner', 'admin', 'member');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.membership_status AS ENUM ('active', 'inactive', 'left', 'removed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.invitation_type AS ENUM ('email', 'link');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.invitation_status AS ENUM ('pending', 'accepted', 'declined', 'expired', 'revoked');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.privacy_visibility AS ENUM ('private', 'band_admins', 'band_members');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.time_format_pref AS ENUM ('12h', '24h');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.weight_unit_pref AS ENUM ('kg', 'lb');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.theme_pref AS ENUM ('system', 'light', 'dark');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Standard updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
