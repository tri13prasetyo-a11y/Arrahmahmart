-- DRAFT ONLY — apply after migrations 01 through 06 and the phone OTP UI.
-- Customer profile and order history are now bound to a Supabase Auth session
-- whose phone_confirmed_at is set by a real OTP verification.
--
-- The old phone-number-only SECURITY DEFINER endpoints are deliberately
-- disabled. Knowing or guessing a WhatsApp number is not identity verification.

BEGIN;

CREATE OR REPLACE FUNCTION private.get_my_customer_info_impl()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_phone text;
  v_alt text;
  v_customer record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Silakan verifikasi nomor telepon terlebih dahulu';
  END IF;

  SELECT regexp_replace(COALESCE(u.phone, ''), '\D', '', 'g')
    INTO v_phone
    FROM auth.users u
   WHERE u.id = (SELECT auth.uid())
     AND u.phone_confirmed_at IS NOT NULL;

  IF NOT FOUND OR v_phone = '' THEN
    RAISE EXCEPTION 'Nomor telepon belum terverifikasi melalui OTP';
  END IF;

  IF v_phone LIKE '0%' THEN
    v_phone := '62' || substring(v_phone FROM 2);
  ELSIF v_phone LIKE '8%' THEN
    v_phone := '62' || v_phone;
  END IF;

  v_alt := CASE
    WHEN v_phone LIKE '62%' THEN '0' || substring(v_phone FROM 3)
    ELSE v_phone
  END;

  SELECT c.name, c.phone, c.address, GREATEST(0, COALESCE(c.points, 0)) AS points
    INTO v_customer
    FROM public.customers c
   WHERE regexp_replace(COALESCE(c.phone, ''), '\D', '', 'g') IN (v_phone, v_alt)
   ORDER BY CASE
     WHEN regexp_replace(COALESCE(c.phone, ''), '\D', '', 'g') = v_phone THEN 0
     ELSE 1
   END
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'name', '',
      'phone', v_phone,
      'address', '',
      'points', 0
    );
  END IF;

  RETURN jsonb_build_object(
    'name', COALESCE(v_customer.name, ''),
    'phone', COALESCE(v_customer.phone, v_phone),
    'address', COALESCE(v_customer.address, ''),
    'points', COALESCE(v_customer.points, 0)
  );
END;
$$;

CREATE OR REPLACE FUNCTION private.get_my_customer_orders_impl()
RETURNS TABLE (
  id text,
  order_code text,
  created_at timestamptz,
  status text,
  payment_status text,
  customer_name text,
  customer_phone text,
  customer_address text,
  shipping_method text,
  payment_method text,
  items_summary text,
  subtotal bigint,
  discount_amount numeric,
  voucher_discount bigint,
  points_discount bigint,
  points_used integer,
  points_earned integer,
  total_amount bigint,
  note text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_phone text;
  v_alt text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Silakan verifikasi nomor telepon terlebih dahulu';
  END IF;

  SELECT regexp_replace(COALESCE(u.phone, ''), '\D', '', 'g')
    INTO v_phone
    FROM auth.users u
   WHERE u.id = (SELECT auth.uid())
     AND u.phone_confirmed_at IS NOT NULL;

  IF NOT FOUND OR v_phone = '' THEN
    RAISE EXCEPTION 'Nomor telepon belum terverifikasi melalui OTP';
  END IF;

  IF v_phone LIKE '0%' THEN
    v_phone := '62' || substring(v_phone FROM 2);
  ELSIF v_phone LIKE '8%' THEN
    v_phone := '62' || v_phone;
  END IF;

  v_alt := CASE
    WHEN v_phone LIKE '62%' THEN '0' || substring(v_phone FROM 3)
    ELSE v_phone
  END;

  RETURN QUERY
  SELECT
    o.id,
    o.order_code,
    o.created_at,
    o.status,
    o.payment_status,
    o.customer_name,
    o.customer_phone,
    o.customer_address,
    o.shipping_method,
    o.payment_method,
    o.items_summary,
    o.subtotal,
    o.discount_amount,
    o.voucher_discount,
    o.points_discount,
    o.points_used,
    o.points_earned,
    o.total_amount,
    o.note
  FROM public.orders o
  WHERE regexp_replace(COALESCE(o.customer_phone, ''), '\D', '', 'g') IN (v_phone, v_alt)
  ORDER BY o.created_at DESC
  LIMIT 30;
END;
$$;

-- Public PostgREST wrappers are SECURITY INVOKER. The implementation
-- lives in the non-exposed private schema and independently checks auth.uid().
CREATE OR REPLACE FUNCTION public.get_my_customer_info()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.get_my_customer_info_impl();
$$;

CREATE OR REPLACE FUNCTION public.get_my_customer_orders()
RETURNS TABLE (
  id text,
  order_code text,
  created_at timestamptz,
  status text,
  payment_status text,
  customer_name text,
  customer_phone text,
  customer_address text,
  shipping_method text,
  payment_method text,
  items_summary text,
  subtotal bigint,
  discount_amount numeric,
  voucher_discount bigint,
  points_discount bigint,
  points_used integer,
  points_earned integer,
  total_amount bigint,
  note text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT * FROM private.get_my_customer_orders_impl();
$$;

-- Remove all legacy endpoints that accepted an arbitrary phone parameter.
REVOKE ALL ON FUNCTION public.get_customer_info_by_phone(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_customer_orders_by_phone(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.customer_get_my_orders_by_phone(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.customer_get_my_points_by_phone(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.customer_get_my_profile_by_phone(text) FROM PUBLIC, anon, authenticated;

-- Retire unused legacy customer RPCs. The current UI uses only the two
-- verified-session RPCs above.
REVOKE ALL ON FUNCTION public.customer_get_my_orders() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.customer_get_my_points() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.customer_get_my_profile() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION private.get_my_customer_info_impl() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.get_my_customer_orders_impl() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.get_my_customer_info_impl() TO authenticated;
GRANT EXECUTE ON FUNCTION private.get_my_customer_orders_impl() TO authenticated;
REVOKE ALL ON FUNCTION public.get_my_customer_info() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_my_customer_orders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_customer_info() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_customer_orders() TO authenticated;

COMMIT;

-- Verification:
-- 1. anon cannot execute any phone-number-only customer lookup function.
-- 2. authenticated user without a verified phone gets an error.
-- 3. verified phone A can retrieve only customer A's profile and orders.
-- 4. verified phone A cannot request phone B as a parameter because no such
--    parameter exists in these RPCs.
-- 5. old localStorage phone values do not establish identity.
