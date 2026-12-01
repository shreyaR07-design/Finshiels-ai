-- =============================================================================
-- FinShield AI - Supabase Schema & Row Level Security (RLS) Policies
-- =============================================================================
-- Instructions:
-- 1. Open your Supabase Dashboard -> SQL Editor -> New Query.
-- 2. Paste and run this script.
--
-- Notes:
-- - Does NOT create a duplicate public.spam_reports table (uses your existing table).
-- - Creates public.support_requests IF NOT EXISTS.
-- - Enables Row Level Security (RLS) on both public.spam_reports and public.support_requests.
-- - Scopes SELECT and INSERT strictly to authenticated users via auth.uid() = user_id.
-- =============================================================================

-- 1. Help Center Support Requests table
CREATE TABLE IF NOT EXISTS public.support_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  category text NOT NULL,
  subject text NOT NULL,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'Submitted',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_requests_user_created
  ON public.support_requests (user_id, created_at DESC);

-- Helpful index on existing spam_reports table if not already present
CREATE INDEX IF NOT EXISTS idx_spam_reports_user_created
  ON public.spam_reports (user_id, created_at DESC);

-- 2. Enable Row Level Security (RLS)
ALTER TABLE public.spam_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_requests ENABLE ROW LEVEL SECURITY;

-- 3. RLS Policies for existing public.spam_reports
-- Note: If your existing spam_reports.user_id column is text instead of uuid,
-- replace (auth.uid() = user_id) with (auth.uid()::text = user_id).
DROP POLICY IF EXISTS "Users can view their own spam reports" ON public.spam_reports;
CREATE POLICY "Users can view their own spam reports"
  ON public.spam_reports
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own spam reports" ON public.spam_reports;
CREATE POLICY "Users can insert their own spam reports"
  ON public.spam_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- 4. RLS Policies for public.support_requests
DROP POLICY IF EXISTS "Users can view their own support requests" ON public.support_requests;
CREATE POLICY "Users can view their own support requests"
  ON public.support_requests
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own support requests" ON public.support_requests;
CREATE POLICY "Users can insert their own support requests"
  ON public.support_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);
