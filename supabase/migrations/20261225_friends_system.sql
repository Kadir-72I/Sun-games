-- SUN GAMES Friends, Friend Codes & Live Party Invites Migration
-- Idempotent: safe to run multiple times in Supabase SQL Editor.

-- 1) Add unique friend_code column (e.g. #4821) to public.sun_profiles
ALTER TABLE public.sun_profiles
  ADD COLUMN IF NOT EXISTS friend_code TEXT;

CREATE OR REPLACE FUNCTION public.generate_unique_sun_friend_code()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  candidate TEXT;
  attempts INTEGER := 0;
BEGIN
  LOOP
    attempts := attempts + 1;
    IF attempts <= 25 THEN
      candidate := '#' || lpad(((floor(random() * 9000))::int + 1000)::text, 4, '0');
    ELSE
      candidate := '#' || lpad(((floor(random() * 90000))::int + 10000)::text, 5, '0');
    END IF;

    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.sun_profiles WHERE friend_code = candidate
    );
  END LOOP;
  RETURN candidate;
END;
$$;

-- Backfill existing profiles without a friend_code
UPDATE public.sun_profiles
SET friend_code = public.generate_unique_sun_friend_code()
WHERE friend_code IS NULL OR btrim(friend_code) = '';

CREATE UNIQUE INDEX IF NOT EXISTS sun_profiles_friend_code_unique_idx
  ON public.sun_profiles (friend_code)
  WHERE friend_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS sun_profiles_name_lower_idx
  ON public.sun_profiles (lower(name));

CREATE OR REPLACE FUNCTION public.sun_profiles_ensure_friend_code()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NEW.friend_code IS NULL OR btrim(NEW.friend_code) = '' THEN
    NEW.friend_code := public.generate_unique_sun_friend_code();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sun_profiles_assign_friend_code_trg ON public.sun_profiles;
CREATE TRIGGER sun_profiles_assign_friend_code_trg
  BEFORE INSERT OR UPDATE ON public.sun_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sun_profiles_ensure_friend_code();

-- 2) Friendships table (pending / accepted / blocked)
CREATE TABLE IF NOT EXISTS public.sun_friendships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL,
  addressee_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'blocked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT sun_friendships_no_self CHECK (requester_id <> addressee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS sun_friendships_unique_pair_idx
  ON public.sun_friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));

CREATE INDEX IF NOT EXISTS sun_friendships_requester_idx
  ON public.sun_friendships (requester_id, status);

CREATE INDEX IF NOT EXISTS sun_friendships_addressee_idx
  ON public.sun_friendships (addressee_id, status);

CREATE OR REPLACE FUNCTION public.sun_touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sun_friendships_touch_updated_at_trg ON public.sun_friendships;
CREATE TRIGGER sun_friendships_touch_updated_at_trg
  BEFORE UPDATE ON public.sun_friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.sun_touch_updated_at();

ALTER TABLE public.sun_friendships ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sun_friendships TO authenticated;

DROP POLICY IF EXISTS "Users can view own friendships" ON public.sun_friendships;
CREATE POLICY "Users can view own friendships"
  ON public.sun_friendships
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = requester_id OR (select auth.uid()) = addressee_id);

DROP POLICY IF EXISTS "Users can send friend requests" ON public.sun_friendships;
CREATE POLICY "Users can send friend requests"
  ON public.sun_friendships
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = requester_id AND status = 'pending');

DROP POLICY IF EXISTS "Users can update own friendships" ON public.sun_friendships;
CREATE POLICY "Users can update own friendships"
  ON public.sun_friendships
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = requester_id OR (select auth.uid()) = addressee_id)
  WITH CHECK (
    ((select auth.uid()) = addressee_id AND status IN ('accepted', 'blocked'))
    OR ((select auth.uid()) = requester_id AND status = 'blocked')
  );

DROP POLICY IF EXISTS "Users can delete own friendships" ON public.sun_friendships;
CREATE POLICY "Users can delete own friendships"
  ON public.sun_friendships
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = requester_id OR (select auth.uid()) = addressee_id);

-- 3) Live Party / Game Invites table
CREATE TABLE IF NOT EXISTS public.sun_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL,
  receiver_id UUID NOT NULL,
  party_code TEXT NOT NULL,
  game_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '10 minutes'),
  CONSTRAINT sun_invites_no_self CHECK (sender_id <> receiver_id)
);

CREATE INDEX IF NOT EXISTS sun_invites_receiver_pending_idx
  ON public.sun_invites (receiver_id, status, expires_at DESC);

CREATE INDEX IF NOT EXISTS sun_invites_sender_idx
  ON public.sun_invites (sender_id, created_at DESC);

ALTER TABLE public.sun_invites ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sun_invites TO authenticated;

DROP POLICY IF EXISTS "Users can view own invites" ON public.sun_invites;
CREATE POLICY "Users can view own invites"
  ON public.sun_invites
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = sender_id OR (select auth.uid()) = receiver_id);

DROP POLICY IF EXISTS "Users can send invites" ON public.sun_invites;
CREATE POLICY "Users can send invites"
  ON public.sun_invites
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = sender_id AND status = 'pending');

DROP POLICY IF EXISTS "Users can respond to own invites" ON public.sun_invites;
CREATE POLICY "Users can respond to own invites"
  ON public.sun_invites
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = sender_id OR (select auth.uid()) = receiver_id)
  WITH CHECK ((select auth.uid()) = sender_id OR (select auth.uid()) = receiver_id);

DROP POLICY IF EXISTS "Users can delete own invites" ON public.sun_invites;
CREATE POLICY "Users can delete own invites"
  ON public.sun_invites
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = sender_id OR (select auth.uid()) = receiver_id);

-- 4) Enable Realtime publication idempotently for live requests & invites
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'sun_friendships'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sun_friendships;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'sun_invites'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sun_invites;
  END IF;
END $$;
