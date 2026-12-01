-- Migration 022: Security hardening and baby profile support
-- 1. Add baby_name column to user_settings
-- 2. Lock down debug_logs RLS policies (if table exists)
-- 3. Allow both owners and shared users to delete user_shares
-- 4. Add SECURITY DEFINER RPC join_album_by_code(p_code TEXT)

-- 1. Add baby_name column to user_settings
ALTER TABLE user_settings
ADD COLUMN IF NOT EXISTS baby_name TEXT;

COMMENT ON COLUMN user_settings.baby_name IS 'Optional display name for the baby/child in the album';

-- 2. Lock down debug_logs table (only if it exists in this environment)
DO $$
BEGIN
  IF to_regclass('public.debug_logs') IS NOT NULL THEN
    ALTER TABLE public.debug_logs ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "Allow all inserts" ON public.debug_logs;
    DROP POLICY IF EXISTS "Allow all reads" ON public.debug_logs;
    DROP POLICY IF EXISTS "Authenticated users can insert their own debug logs" ON public.debug_logs;
    DROP POLICY IF EXISTS "Authenticated users can read their own debug logs" ON public.debug_logs;

    CREATE POLICY "Authenticated users can insert their own debug logs"
      ON public.debug_logs
      FOR INSERT
      TO authenticated
      WITH CHECK (auth.uid()::text = user_id::text);

    CREATE POLICY "Authenticated users can read their own debug logs"
      ON public.debug_logs
      FOR SELECT
      TO authenticated
      USING (auth.uid()::text = user_id::text);
  END IF;
END $$;

-- 3. Fix user_shares DELETE policy so both owners (revoking) and shared users (leaving) can delete
DROP POLICY IF EXISTS "Users can delete their own shares" ON user_shares;
DROP POLICY IF EXISTS "Users can delete shares they own or joined" ON user_shares;

CREATE POLICY "Users can delete shares they own or joined"
  ON user_shares
  FOR DELETE
  TO authenticated
  USING (auth.uid() = owner_user_id OR auth.uid() = shared_user_id);

-- 4. SECURITY DEFINER RPC to join an album by invite code without exposing user_settings broadly
CREATE OR REPLACE FUNCTION public.join_album_by_code(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_code TEXT := TRIM(COALESCE(p_code, ''));
  v_owner RECORD;
BEGIN
  IF v_caller_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'owner_user_id', NULL,
      'baby_birthdate', NULL,
      'baby_name', NULL,
      'error', 'Not authenticated'
    );
  END IF;

  IF v_code = '' THEN
    RETURN jsonb_build_object(
      'success', false,
      'owner_user_id', NULL,
      'baby_birthdate', NULL,
      'baby_name', NULL,
      'error', 'Invalid invite code'
    );
  END IF;

  SELECT user_id, baby_birthdate, baby_name
  INTO v_owner
  FROM public.user_settings
  WHERE invite_code = v_code
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'owner_user_id', NULL,
      'baby_birthdate', NULL,
      'baby_name', NULL,
      'error', 'Invalid invite code'
    );
  END IF;

  IF v_owner.user_id = v_caller_id THEN
    RETURN jsonb_build_object(
      'success', false,
      'owner_user_id', NULL,
      'baby_birthdate', NULL,
      'baby_name', NULL,
      'error', 'You cannot join your own album'
    );
  END IF;

  INSERT INTO public.user_shares (owner_user_id, shared_user_id)
  VALUES (v_owner.user_id, v_caller_id)
  ON CONFLICT (owner_user_id, shared_user_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'owner_user_id', v_owner.user_id,
    'baby_birthdate', v_owner.baby_birthdate,
    'baby_name', v_owner.baby_name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_album_by_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_album_by_code(TEXT) TO authenticated;
