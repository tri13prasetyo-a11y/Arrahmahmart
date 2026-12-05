-- DRAFT ONLY — apply after drafts 01, 02 and 03 have been reviewed.
-- This is an explicit allow-list for public SECURITY DEFINER RPC execution.
-- The application RPC inventory was checked against the current modular source:
--   customer: get_customer_info_by_phone, get_customer_orders_by_phone
--   checkout: submit_order_safe
--   admin: is_admin, admin_update_order_status, admin_toggle_order_payment_status,
--          delete_order_with_restore
--
-- The phone-based customer history behavior is intentionally preserved because
-- the owner requested no OTP change. This still exposes private data to anyone
-- who knows a customer's WhatsApp number; document and monitor this risk.

BEGIN;

-- Revoke every legacy UUID overload as well. Leaving even one overload
-- executable preserves a second, less-reviewed path to the same operation.
REVOKE ALL ON FUNCTION public.admin_toggle_order_payment_status(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_update_order_status(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_order_transaction(uuid) FROM PUBLIC, anon, authenticated;

-- Remove public execution from legacy or unused privileged RPCs.
REVOKE ALL ON FUNCTION public.admin_reset_all_points() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_order_transaction(uuid, text, text, text, text, text, jsonb, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.customer_get_my_orders() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.customer_get_my_orders_by_phone(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.customer_get_my_points() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.customer_get_my_points_by_phone(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.customer_get_my_profile() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.customer_get_my_profile_by_phone(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grant_order_points_safe(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_auto_grant_points_on_complete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_order_transaction(text) FROM PUBLIC, anon, authenticated;

-- Remove default PUBLIC/anon execution from the required RPCs first.
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_customer_info_by_phone(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_customer_orders_by_phone(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.submit_order_safe(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_update_order_status(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_toggle_order_payment_status(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_order_with_restore(text, text) FROM PUBLIC, anon, authenticated;

-- Customer flow remains the existing WhatsApp-number flow.
GRANT EXECUTE ON FUNCTION public.get_customer_info_by_phone(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_customer_orders_by_phone(text) TO anon, authenticated;

-- Public checkout remains available only through the validated transaction RPC.
GRANT EXECUTE ON FUNCTION public.submit_order_safe(jsonb) TO anon, authenticated;

-- Admin-only RPCs require a signed-in user. Each function independently checks
-- public.is_admin() before making a change.
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_order_status(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_toggle_order_payment_status(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_order_with_restore(text, text) TO authenticated;

-- Pin search_path for the two phone lookup functions, which remain SECURITY DEFINER.
ALTER FUNCTION public.get_customer_info_by_phone(text)
  SET search_path = public, pg_temp;
ALTER FUNCTION public.get_customer_orders_by_phone(text)
  SET search_path = public, pg_temp;

COMMIT;

-- Verification after applying:
-- 1. anon can execute only the customer phone lookup RPCs and submit_order_safe.
-- 2. anon cannot execute is_admin, order-status, payment-status, delete, reset,
--    legacy create-order, or grant-points RPCs.
-- 3. authenticated non-admin users are rejected by each admin RPC.
-- 4. an admin can use all current order-management controls.
-- 5. the trigger still grants points when an order transitions to Selesai.
