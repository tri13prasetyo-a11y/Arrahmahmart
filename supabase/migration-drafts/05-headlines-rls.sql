-- DRAFT ONLY — do not apply until the public content access model is approved.
-- Supabase security advisor found public.headlines has policies but RLS is OFF.
-- The current policies are broad FOR ALL USING (true), so they are ineffective
-- while RLS is disabled and would become overly permissive if RLS were enabled
-- without replacing them.
--
-- Proposed access model:
--   anon/authenticated: read public headline content
--   authenticated admin (public.is_admin()): insert/update/delete
-- This is a draft because the owner must approve whether public headlines are
-- intentionally readable and whether the admin UI needs direct CRUD.

BEGIN;

ALTER TABLE public.headlines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public Access Headlines" ON public.headlines;
DROP POLICY IF EXISTS "Public all headlines" ON public.headlines;
DROP POLICY IF EXISTS headlines_public_read ON public.headlines;
DROP POLICY IF EXISTS headlines_admin_all ON public.headlines;
DROP POLICY IF EXISTS headlines_admin_insert ON public.headlines;
DROP POLICY IF EXISTS headlines_admin_update ON public.headlines;
DROP POLICY IF EXISTS headlines_admin_delete ON public.headlines;

REVOKE ALL ON TABLE public.headlines FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.headlines TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.headlines TO authenticated;

CREATE POLICY headlines_public_read
  ON public.headlines
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY headlines_admin_insert
  ON public.headlines
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY headlines_admin_update
  ON public.headlines
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY headlines_admin_delete
  ON public.headlines
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

COMMIT;

-- Verify after explicit approval and application:
-- 1. anon can SELECT headlines but cannot INSERT/UPDATE/DELETE.
-- 2. authenticated non-admin can SELECT but cannot INSERT/UPDATE/DELETE.
-- 3. authenticated admin can perform the intended content-management actions.
-- 4. Supabase security advisor no longer reports RLS disabled for headlines.
