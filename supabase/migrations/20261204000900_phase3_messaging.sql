-- BandTime Phase 3 — Migration 0009: Messaging Channels, Messages, Reactions, Reads & Attachments

-- =========================================================================
-- 1. Phase 3 Enums
-- =========================================================================
CREATE TYPE public.conversation_type AS ENUM ('general', 'announcements', 'event_discussion', 'system');
CREATE TYPE public.notification_priority AS ENUM ('high', 'normal');
CREATE TYPE public.delivery_channel AS ENUM ('push', 'email');
CREATE TYPE public.delivery_status AS ENUM ('pending', 'sending', 'sent', 'failed', 'skipped');
CREATE TYPE public.device_platform AS ENUM ('ios', 'android');
CREATE TYPE public.attachment_entity_type AS ENUM (
  'event', 'song', 'message', 'equipment_shared', 'equipment_private'
);

-- =========================================================================
-- 2. Conversations (Independent Band Channels & Event Discussions)
-- =========================================================================
CREATE TABLE public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  conversation_type public.conversation_type NOT NULL,
  event_id uuid,
  title text CHECK (title IS NULL OR char_length(title) <= 160),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (band_id, id),
  FOREIGN KEY (band_id, event_id) REFERENCES public.events(band_id, id) ON DELETE CASCADE,
  CHECK (
    (conversation_type = 'event_discussion' AND event_id IS NOT NULL)
    OR (conversation_type <> 'event_discussion' AND event_id IS NULL)
  )
);

-- Exactly one General, Announcements, and System channel per band
CREATE UNIQUE INDEX uq_conversations_band_singleton
  ON public.conversations (band_id, conversation_type)
  WHERE conversation_type IN ('general', 'announcements', 'system');

-- At most one Event Discussion channel per event
CREATE UNIQUE INDEX uq_conversations_event
  ON public.conversations (event_id)
  WHERE event_id IS NOT NULL;

CREATE INDEX idx_conversations_band
  ON public.conversations (band_id, conversation_type);

-- =========================================================================
-- 3. Messages, Reactions & High-Water Mark Reads
-- =========================================================================
CREATE TABLE public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  sender_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  body text CHECK (body IS NULL OR char_length(body) <= 5000),
  reply_to_message_id uuid,
  is_pinned boolean NOT NULL DEFAULT false,
  pinned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  pinned_at timestamptz,
  system_entity_type text,
  system_entity_id uuid,
  edited_at timestamptz,
  deleted_at timestamptz,
  deleted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (band_id, conversation_id, id),
  FOREIGN KEY (band_id, conversation_id) REFERENCES public.conversations(band_id, id) ON DELETE CASCADE,
  FOREIGN KEY (band_id, conversation_id, reply_to_message_id)
    REFERENCES public.messages(band_id, conversation_id, id) ON DELETE SET NULL
);

CREATE INDEX idx_messages_conversation_created
  ON public.messages (conversation_id, created_at DESC, id);

CREATE INDEX idx_messages_pinned
  ON public.messages (conversation_id, pinned_at DESC)
  WHERE is_pinned = true AND deleted_at IS NULL;

CREATE TABLE public.message_reactions (
  message_id uuid NOT NULL,
  band_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji text NOT NULL CHECK (char_length(trim(emoji)) BETWEEN 1 AND 16),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, emoji),
  FOREIGN KEY (band_id, conversation_id, message_id)
    REFERENCES public.messages(band_id, conversation_id, id) ON DELETE CASCADE
);

CREATE INDEX idx_message_reactions_message
  ON public.message_reactions (message_id);

CREATE TABLE public.message_reads (
  conversation_id uuid NOT NULL,
  band_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_read_message_id uuid,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id),
  FOREIGN KEY (band_id, conversation_id) REFERENCES public.conversations(band_id, id) ON DELETE CASCADE,
  FOREIGN KEY (band_id, conversation_id, last_read_message_id)
    REFERENCES public.messages(band_id, conversation_id, id) ON DELETE SET NULL
);

CREATE INDEX idx_message_reads_user
  ON public.message_reads (user_id, band_id);

-- =========================================================================
-- 4. Attachments Metadata (files live in private Storage buckets)
-- =========================================================================
CREATE TABLE public.attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  entity_type public.attachment_entity_type NOT NULL,
  entity_id uuid NOT NULL,
  storage_bucket text NOT NULL,
  storage_path text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (char_length(trim(file_name)) BETWEEN 1 AND 255),
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_attachments_entity
  ON public.attachments (entity_type, entity_id);

-- =========================================================================
-- 5. Default Channels & Message Mutation Guard Triggers
-- =========================================================================

-- Auto-create General, Announcements, and System channels for every band
CREATE OR REPLACE FUNCTION public.handle_band_create_default_channels()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.conversations (band_id, conversation_type, title)
  VALUES
    (NEW.id, 'general'::public.conversation_type, 'General chat'),
    (NEW.id, 'announcements'::public.conversation_type, 'Announcements'),
    (NEW.id, 'system'::public.conversation_type, 'System messages')
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_band_create_default_channels
  AFTER INSERT ON public.bands
  FOR EACH ROW EXECUTE FUNCTION public.handle_band_create_default_channels();

-- Auto-create Event Discussion channel when an event is created
CREATE OR REPLACE FUNCTION public.handle_event_create_discussion_channel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.conversations (band_id, conversation_type, event_id, title)
  VALUES (NEW.band_id, 'event_discussion'::public.conversation_type, NEW.id, NEW.title)
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_event_create_discussion_channel
  AFTER INSERT ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.handle_event_create_discussion_channel();

-- Guard direct client message updates (immutable identity fields; pin/moderation restricted to Admin RPC)
CREATE OR REPLACE FUNCTION public.guard_message_updates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_trusted boolean := COALESCE(current_setting('bandtime.trusted_message_rpc', true) = 'true', false);
BEGIN
  IF NEW.band_id IS DISTINCT FROM OLD.band_id
     OR NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Message routing and author metadata cannot be modified'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT v_trusted AND (
    NEW.is_pinned IS DISTINCT FROM OLD.is_pinned
    OR NEW.pinned_by IS DISTINCT FROM OLD.pinned_by
    OR NEW.pinned_at IS DISTINCT FROM OLD.pinned_at
  ) AND NOT public.is_band_admin(OLD.band_id) THEN
    RAISE EXCEPTION 'Only Band Owner or Admin can pin or unpin messages'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.body IS DISTINCT FROM OLD.body AND NEW.deleted_at IS NULL THEN
    NEW.edited_at := now();
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_message_updates
  BEFORE UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.guard_message_updates();

-- Backfill default channels for any already-existing bands & events
INSERT INTO public.conversations (band_id, conversation_type, title)
SELECT b.id, ctype, ctitle
FROM public.bands b
CROSS JOIN (
  VALUES
    ('general'::public.conversation_type, 'General chat'),
    ('announcements'::public.conversation_type, 'Announcements'),
    ('system'::public.conversation_type, 'System messages')
) AS defaults(ctype, ctitle)
ON CONFLICT DO NOTHING;

INSERT INTO public.conversations (band_id, conversation_type, event_id, title)
SELECT e.band_id, 'event_discussion'::public.conversation_type, e.id, e.title
FROM public.events e
ON CONFLICT DO NOTHING;
