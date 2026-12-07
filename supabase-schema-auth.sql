-- Supabase Authentication Schema for Clever Dog Admin Panel
-- Run this in your Supabase SQL Editor

-- Users table to store role information
-- This table extends Supabase's auth.users table
CREATE TABLE IF NOT EXISTS admin_users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'employee', 'platschef')) DEFAULT 'employee',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable Row Level Security
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;

-- Policy: Users can read their own data
CREATE POLICY "Users can view their own data"
  ON admin_users
  FOR SELECT
  USING (auth.uid() = id);

-- Policy: Only authenticated users can read all user data (for admin panel)
CREATE POLICY "Authenticated users can view all user data"
  ON admin_users
  FOR SELECT
  TO authenticated
  USING (true);

-- Do not automatically grant a role when Auth creates a user.
-- Apply the numbered staff registration migrations for the trusted server flow.
DO $bootstrap$
BEGIN
  IF to_regprocedure('public.handle_new_user()') IS NULL THEN
    EXECUTE $definition$
      CREATE FUNCTION public.handle_new_user() RETURNS trigger
      LANGUAGE plpgsql SET search_path = pg_catalog, public AS
      $body$ BEGIN RETURN NEW; END; $body$
    $definition$;
  END IF;
END;
$bootstrap$;

-- Function to get user role
CREATE OR REPLACE FUNCTION public.get_user_role(user_id UUID)
RETURNS TEXT AS $$
BEGIN
  RETURN (SELECT role FROM admin_users WHERE id = user_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant necessary permissions
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON admin_users TO authenticated;

