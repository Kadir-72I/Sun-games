-- SUN GAMES Core Schema & Row-Level Security Migration
-- Idempotent: safe to run on a fresh Supabase project or an existing database.
-- Covers the 5 core tables:
--   1. public.sun_profiles
--   2. public.sun_game_saves
--   3. public.sun_rooms
--   4. public.sun_matches
--   5. public.sun_match_participants

-- Shared updated_at trigger helper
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

-- ============================================================================
-- 1. public.sun_profiles (Player profile, ELO rating, per-game stats)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.sun_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Oyuncu' CHECK (char_length(btrim(name)) BETWEEN 1 AND 32),
  avatar_id TEXT NOT NULL DEFAULT 'mask' CHECK (char_length(avatar_id) BETWEEN 1 AND 32),
  title TEXT NOT NULL DEFAULT 'Çaylak' CHECK (char_length(title) BETWEEN 1 AND 48),
  friend_code TEXT,
  elo INTEGER NOT NULL DEFAULT 1000 CHECK (elo BETWEEN 100 AND 5000),
  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  losses INTEGER NOT NULL DEFAULT 0 CHECK (losses >= 0),
  draws INTEGER NOT NULL DEFAULT 0 CHECK (draws >= 0),
  matches INTEGER NOT NULL DEFAULT 0 CHECK (matches >= 0),
  per_game JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sun_profiles_elo_idx
  ON public.sun_profiles (elo DESC, wins DESC);

CREATE INDEX IF NOT EXISTS sun_profiles_name_lower_idx
  ON public.sun_profiles (lower(name));

CREATE UNIQUE INDEX IF NOT EXISTS sun_profiles_friend_code_unique_idx
  ON public.sun_profiles (friend_code)
  WHERE friend_code IS NOT NULL;

DROP TRIGGER IF EXISTS sun_profiles_touch_updated_at_trg ON public.sun_profiles;
CREATE TRIGGER sun_profiles_touch_updated_at_trg
  BEFORE UPDATE ON public.sun_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sun_touch_updated_at();

ALTER TABLE public.sun_profiles ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.sun_profiles TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.sun_profiles TO authenticated;

DROP POLICY IF EXISTS "Public leaderboard can read profiles" ON public.sun_profiles;
CREATE POLICY "Public leaderboard can read profiles"
  ON public.sun_profiles
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can insert own profile" ON public.sun_profiles;
CREATE POLICY "Users can insert own profile"
  ON public.sun_profiles
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.sun_profiles;
CREATE POLICY "Users can update own profile"
  ON public.sun_profiles
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own profile" ON public.sun_profiles;
CREATE POLICY "Users can delete own profile"
  ON public.sun_profiles
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 2. public.sun_game_saves (Per-game cloud save sync — strict owner-only RLS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.sun_game_saves (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL CHECK (char_length(game_id) BETWEEN 2 AND 64),
  save_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, game_id)
);

CREATE INDEX IF NOT EXISTS sun_game_saves_user_updated_idx
  ON public.sun_game_saves (user_id, updated_at DESC);

ALTER TABLE public.sun_game_saves ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.sun_game_saves FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sun_game_saves TO authenticated;

DROP POLICY IF EXISTS "Users can view own game saves" ON public.sun_game_saves;
CREATE POLICY "Users can view own game saves"
  ON public.sun_game_saves
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert own game saves" ON public.sun_game_saves;
CREATE POLICY "Users can insert own game saves"
  ON public.sun_game_saves
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own game saves" ON public.sun_game_saves;
CREATE POLICY "Users can update own game saves"
  ON public.sun_game_saves
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own game saves" ON public.sun_game_saves;
CREATE POLICY "Users can delete own game saves"
  ON public.sun_game_saves
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 3. public.sun_rooms (Public cloud room directory)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.sun_rooms (
  code TEXT PRIMARY KEY CHECK (char_length(code) BETWEEN 2 AND 16),
  game TEXT NOT NULL CHECK (char_length(game) BETWEEN 2 AND 32),
  host_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  host_name TEXT NOT NULL DEFAULT 'Host' CHECK (char_length(host_name) BETWEEN 1 AND 32),
  label TEXT NOT NULL DEFAULT '' CHECK (char_length(label) <= 80),
  player_count INTEGER NOT NULL DEFAULT 1 CHECK (player_count BETWEEN 0 AND 16),
  max_players INTEGER NOT NULL DEFAULT 4 CHECK (max_players BETWEEN 2 AND 16),
  in_game BOOLEAN NOT NULL DEFAULT false,
  has_password BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sun_rooms_game_updated_idx
  ON public.sun_rooms (game, updated_at DESC);

CREATE INDEX IF NOT EXISTS sun_rooms_host_user_idx
  ON public.sun_rooms (host_user_id);

ALTER TABLE public.sun_rooms ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.sun_rooms TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.sun_rooms TO authenticated;

DROP POLICY IF EXISTS "Anyone can list active rooms" ON public.sun_rooms;
CREATE POLICY "Anyone can list active rooms"
  ON public.sun_rooms
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Host can create own room listing" ON public.sun_rooms;
CREATE POLICY "Host can create own room listing"
  ON public.sun_rooms
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = host_user_id);

DROP POLICY IF EXISTS "Host can update own room listing" ON public.sun_rooms;
CREATE POLICY "Host can update own room listing"
  ON public.sun_rooms
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = host_user_id)
  WITH CHECK ((select auth.uid()) = host_user_id);

DROP POLICY IF EXISTS "Host can delete own room listing" ON public.sun_rooms;
CREATE POLICY "Host can delete own room listing"
  ON public.sun_rooms
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = host_user_id);

-- ============================================================================
-- 4. public.sun_matches (Match history records)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.sun_matches (
  match_id TEXT PRIMARY KEY CHECK (char_length(match_id) BETWEEN 4 AND 128),
  game TEXT NOT NULL CHECK (char_length(game) BETWEEN 2 AND 32),
  mode TEXT NOT NULL DEFAULT 'standart' CHECK (char_length(mode) BETWEEN 1 AND 32),
  duration_sec INTEGER NOT NULL DEFAULT 0 CHECK (duration_sec >= 0 AND duration_sec <= 86400),
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  played_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sun_matches_game_played_idx
  ON public.sun_matches (game, played_at DESC);

CREATE INDEX IF NOT EXISTS sun_matches_played_at_idx
  ON public.sun_matches (played_at DESC);

CREATE INDEX IF NOT EXISTS sun_matches_created_by_idx
  ON public.sun_matches (created_by);

ALTER TABLE public.sun_matches ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.sun_matches TO anon, authenticated;
GRANT INSERT ON public.sun_matches TO authenticated;

DROP POLICY IF EXISTS "Anyone can read recent matches" ON public.sun_matches;
CREATE POLICY "Anyone can read recent matches"
  ON public.sun_matches
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can record own match" ON public.sun_matches;
CREATE POLICY "Authenticated users can record own match"
  ON public.sun_matches
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = created_by);

-- ============================================================================
-- 5. public.sun_match_participants (Per-player match outcomes & ELO deltas)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.sun_match_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id TEXT NOT NULL REFERENCES public.sun_matches(match_id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  player_name TEXT NOT NULL DEFAULT 'Oyuncu' CHECK (char_length(player_name) BETWEEN 1 AND 32),
  won BOOLEAN NOT NULL DEFAULT false,
  draw BOOLEAN NOT NULL DEFAULT false,
  elo_delta INTEGER NOT NULL DEFAULT 0 CHECK (elo_delta BETWEEN -100 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT sun_match_participants_unique_player UNIQUE (match_id, user_id)
);

CREATE INDEX IF NOT EXISTS sun_match_participants_match_idx
  ON public.sun_match_participants (match_id);

CREATE INDEX IF NOT EXISTS sun_match_participants_user_idx
  ON public.sun_match_participants (user_id, created_at DESC);

ALTER TABLE public.sun_match_participants ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.sun_match_participants TO anon, authenticated;
GRANT INSERT ON public.sun_match_participants TO authenticated;

DROP POLICY IF EXISTS "Anyone can read match participants" ON public.sun_match_participants;
CREATE POLICY "Anyone can read match participants"
  ON public.sun_match_participants
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can record own match participation" ON public.sun_match_participants;
CREATE POLICY "Users can record own match participation"
  ON public.sun_match_participants
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);
