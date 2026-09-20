-- ============================================================
-- MIGRATION v5: Announcement Targeting + Announcements Policy Fix
-- Run this in the Supabase SQL Editor
-- ============================================================

-- 1. Add target_role column to announcements
--    Allowed values: 'all' | 'ambassador' | 'dept_ambassador' | 'reviewer'
--    Default 'all' keeps all existing announcements visible to everyone
ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS target_role text NOT NULL DEFAULT 'all';

-- 2. (Optional) Add index for faster filtering
CREATE INDEX IF NOT EXISTS idx_announcements_target_role
  ON public.announcements(active, target_role);

-- Done. No RLS change needed — existing policy allows authenticated users
-- to read announcements; client-side filtering by target_role is done in the app.
