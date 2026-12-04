-- public_profiles: security_invoker view backed by a SECURITY DEFINER whitelist function
--
-- Why: public_profiles was switched to security_invoker = true in the dashboard
-- (Supabase "security definer view" advisor). With profiles RLS = "own row only"
-- and no anon grant on profiles, the view then returned:
--   * logged-out visitors: "permission denied for table profiles"
--   * logged-in users:     only their own row
-- so provider names, avatars and verification badges disappeared from service
-- pages, booking pages, reviews and dashboards.
--
-- Fix: keep the view security_invoker (advisor-clean) and read through
-- public_profile_rows(), a SECURITY DEFINER function that returns ONLY the
-- public whitelist below. profiles RLS and grants are unchanged: nobody gains
-- access to phone, phone_number, email, id_card_url, id_card_link, role,
-- verification_status, rejection_reason or verification dates.
--
-- The view keeps the same name, columns, order and types, so no app changes.

CREATE OR REPLACE FUNCTION public.public_profile_rows()
RETURNS TABLE (
    id uuid,
    first_name text,
    last_name text,
    full_name text,
    username text,
    avatar_url text,
    is_verified boolean,
    account_type text,
    business_name text,
    has_business_license boolean,
    bio text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.id, p.first_name, p.last_name,
           TRIM(BOTH FROM (p.first_name || ' ' || COALESCE(p.last_name, ''))) AS full_name,
           p.username, p.avatar_url, p.is_verified,
           p.account_type, p.business_name, p.has_business_license,
           p.bio
    FROM public.profiles p
$$;

COMMENT ON FUNCTION public.public_profile_rows() IS
    'Public, non-sensitive profile fields for every user (names, avatar, badges, bio). Backs the public_profiles view. Never add PII columns here.';

REVOKE ALL ON FUNCTION public.public_profile_rows() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_profile_rows() TO anon, authenticated, service_role;

CREATE OR REPLACE VIEW public.public_profiles
WITH (security_invoker = true) AS
SELECT id, first_name, last_name, full_name, username, avatar_url, is_verified,
       account_type, business_name, has_business_license, bio
FROM public.public_profile_rows();

REVOKE ALL ON public.public_profiles FROM anon, authenticated;
GRANT SELECT ON public.public_profiles TO anon, authenticated, service_role;
