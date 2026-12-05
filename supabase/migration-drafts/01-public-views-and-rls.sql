-- DRAFT ONLY — DO NOT APPLY TO PRODUCTION YET.
-- Purpose: replace unrestricted public table policies with read-only catalogue access,
-- preserve public order/request workflows through approved RPC/INSERT paths, and
-- make public catalogue views safe for Postgres 17 SECURITY INVOKER semantics.
--
-- Preconditions:
-- 1. Take a verified Supabase backup.
-- 2. Review this file against the current live schema and application release.
-- 3. Apply together with the transaction-RPC hardening draft after end-to-end tests.
-- 4. This draft intentionally does not change orders, customers, points or stock data.

BEGIN;

-- Add the store address field used by the existing admin settings form.
ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS store_address text;

-- ---------------------------------------------------------------------------
-- 1. Keep a public-safe bundle item snapshot without exposing internal HPP data.
-- The original bundles.items column is preserved for admin calculations/history.
-- Only the allow-listed items_public column is exposed through public_bundles.
-- ---------------------------------------------------------------------------

ALTER TABLE public.bundles
  ADD COLUMN IF NOT EXISTS items_public jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE OR REPLACE FUNCTION public.sync_public_bundle_items()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_items jsonb;
BEGIN
  SELECT COALESCE(
    jsonb_agg(
      jsonb_strip_nulls(
        jsonb_build_object(
          'product_id', item->>'product_id',
          'name', item->>'name',
          'qty',
            CASE
              WHEN COALESCE(item->>'qty', '') ~ '^[0-9]{1,6}$'
                THEN (item->>'qty')::integer
              ELSE 1
            END,
          'price',
            CASE
              WHEN COALESCE(item->>'price', '') ~ '^[0-9]{1,12}([.][0-9]{1,2})?$'
                THEN (item->>'price')::numeric
              ELSE 0
            END,
          'points',
            CASE
              WHEN COALESCE(item->>'points', '') ~ '^[0-9]{1,6}$'
                THEN (item->>'points')::integer
              ELSE 0
            END
        )
      )
      ORDER BY ord
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM jsonb_array_elements(
    CASE
      WHEN jsonb_typeof(COALESCE(NEW.items, '[]'::jsonb)) = 'array'
        THEN COALESCE(NEW.items, '[]'::jsonb)
      ELSE '[]'::jsonb
    END
  ) WITH ORDINALITY AS source(item, ord)
  WHERE jsonb_typeof(item) = 'object';

  NEW.items_public := COALESCE(v_items, '[]'::jsonb);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bundles_sync_public_items ON public.bundles;
CREATE TRIGGER bundles_sync_public_items
BEFORE INSERT OR UPDATE OF items ON public.bundles
FOR EACH ROW
EXECUTE FUNCTION public.sync_public_bundle_items();

-- Backfill only the new public projection; preserve bundles.items unchanged.
UPDATE public.bundles SET items = items;

-- ---------------------------------------------------------------------------
-- 2. Public catalogue views. Keep the existing view columns in their current
-- order and append the additional fields required by the customer storefront.
-- SECURITY INVOKER makes underlying table privileges and RLS apply to the caller.
-- ---------------------------------------------------------------------------

-- Harden existing public synchronization trigger functions. They are
-- invoked by table triggers only and are not public RPC endpoints.
ALTER FUNCTION public.sync_tebus_murah_columns()
  SET search_path = pg_catalog, public, pg_temp;
REVOKE ALL ON FUNCTION public.sync_tebus_murah_columns() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.sync_public_bundle_items()
  SET search_path = pg_catalog, public, pg_temp;
REVOKE ALL ON FUNCTION public.sync_public_bundle_items() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE VIEW public.public_products AS
SELECT
  id, name, price, promo_price, stock, points, tier_prices, variants,
  image_url, img_fit, img_height, created_at
FROM public.products;
ALTER VIEW public.public_products SET (security_invoker = true);

-- Backfill the safe bundle projection for rows created before this migration.
-- The BEFORE trigger strips private item fields into items_public.
UPDATE public.bundles
   SET items = COALESCE(items, '[]'::jsonb);

CREATE OR REPLACE VIEW public.public_bundles AS
SELECT
  id, theme, product_1_id, product_2_id, product_3_id, product_4_id,
  product_5_id, original_price, promo_price, image_url, start_date,
  end_date, created_at,
  name, bundle_price, items_public AS items, is_active
FROM public.bundles;
ALTER VIEW public.public_bundles SET (security_invoker = true);

CREATE OR REPLACE VIEW public.public_tebus_murah AS
SELECT
  id, product_id, product_name, normal_price, tebus_price, min_spend,
  image_url, start_date, end_date, created_at,
  max_qty, allow_multiple, is_active
FROM public.tebus_murah;
ALTER VIEW public.public_tebus_murah SET (security_invoker = true);

CREATE OR REPLACE VIEW public.public_vouchers AS
SELECT
  id, code, name, discount_amount, min_spend, max_uses, used_count, created_at,
  discount_type, discount_value, quota, is_active
FROM public.vouchers;
ALTER VIEW public.public_vouchers SET (security_invoker = true);

CREATE OR REPLACE VIEW public.public_store_settings AS
SELECT
  id, store_name, tagline, logo_url, wa_admin, bank_accounts, point_value, created_at,
  point_value_rupiah, point_min_spend, point_earn_amount, points_enabled,
  store_address
FROM public.store_settings;
ALTER VIEW public.public_store_settings SET (security_invoker = true);

-- ---------------------------------------------------------------------------
-- 3. Remove the current permissive ALL policies. Recreate operation-specific
-- policies. The old policy names are listed from the live database audit.
-- ---------------------------------------------------------------------------

ALTER TABLE public.headlines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public all bundles" ON public.bundles;
DROP POLICY IF EXISTS "admin_all_bundles" ON public.bundles;
DROP POLICY IF EXISTS "public_all_bundles" ON public.bundles;

DROP POLICY IF EXISTS "Public Access Customers" ON public.customers;
DROP POLICY IF EXISTS "Public all customers" ON public.customers;
DROP POLICY IF EXISTS "admin_all_customers" ON public.customers;
DROP POLICY IF EXISTS "public_all_customers" ON public.customers;

DROP POLICY IF EXISTS "Public Access Headlines" ON public.headlines;
DROP POLICY IF EXISTS "Public all headlines" ON public.headlines;

DROP POLICY IF EXISTS "Public Access Orders" ON public.orders;
DROP POLICY IF EXISTS "Public all orders" ON public.orders;
DROP POLICY IF EXISTS "admin_all_orders" ON public.orders;
DROP POLICY IF EXISTS "public_all_orders" ON public.orders;

DROP POLICY IF EXISTS "Public Access Discounts" ON public.period_discounts;
DROP POLICY IF EXISTS "Public all period_discounts" ON public.period_discounts;

DROP POLICY IF EXISTS "Public all product_requests" ON public.product_requests;
DROP POLICY IF EXISTS "admin_manage_requests" ON public.product_requests;
DROP POLICY IF EXISTS "anon_insert_requests" ON public.product_requests;
DROP POLICY IF EXISTS "public_all_product_requests" ON public.product_requests;

DROP POLICY IF EXISTS "Public Access Products" ON public.products;
DROP POLICY IF EXISTS "Public all products" ON public.products;
DROP POLICY IF EXISTS "admin_all_products" ON public.products;
DROP POLICY IF EXISTS "public_all_products" ON public.products;

DROP POLICY IF EXISTS "Public all store_headlines" ON public.store_headlines;

DROP POLICY IF EXISTS "Public Access Settings" ON public.store_settings;
DROP POLICY IF EXISTS "Public all store_settings" ON public.store_settings;
DROP POLICY IF EXISTS "admin_all_settings" ON public.store_settings;
DROP POLICY IF EXISTS "public_all_store_settings" ON public.store_settings;

DROP POLICY IF EXISTS "Public Access Tebus Murah" ON public.tebus_murah;
DROP POLICY IF EXISTS "Public all tebus_murah" ON public.tebus_murah;
DROP POLICY IF EXISTS "admin_all_tebus" ON public.tebus_murah;
DROP POLICY IF EXISTS "public_all_tebus_murah" ON public.tebus_murah;

DROP POLICY IF EXISTS "Public all vercel_quota_logs" ON public.vercel_quota_logs;
DROP POLICY IF EXISTS "public_all_vercel_quota_logs" ON public.vercel_quota_logs;

DROP POLICY IF EXISTS "Public Access Vouchers" ON public.vouchers;
DROP POLICY IF EXISTS "Public all vouchers" ON public.vouchers;
DROP POLICY IF EXISTS "admin_all_vouchers" ON public.vouchers;
DROP POLICY IF EXISTS "public_all_vouchers" ON public.vouchers;

-- Public catalogue reads.
CREATE POLICY products_public_read ON public.products
  FOR SELECT TO anon USING (true);
CREATE POLICY products_admin_all ON public.products
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY bundles_public_read ON public.bundles
  FOR SELECT TO anon USING (true);
CREATE POLICY bundles_admin_all ON public.bundles
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY tebus_murah_public_read ON public.tebus_murah
  FOR SELECT TO anon USING (true);
CREATE POLICY tebus_murah_admin_all ON public.tebus_murah
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY vouchers_public_read ON public.vouchers
  FOR SELECT TO anon USING (true);
CREATE POLICY vouchers_admin_all ON public.vouchers
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY store_settings_public_read ON public.store_settings
  FOR SELECT TO anon USING (true);
CREATE POLICY store_settings_admin_all ON public.store_settings
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY headlines_public_read ON public.headlines
  FOR SELECT TO anon USING (true);
CREATE POLICY headlines_admin_all ON public.headlines
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY period_discounts_public_read ON public.period_discounts
  FOR SELECT TO anon USING (true);
CREATE POLICY period_discounts_admin_all ON public.period_discounts
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY store_headlines_public_read ON public.store_headlines
  FOR SELECT TO anon USING (true);
CREATE POLICY store_headlines_admin_all ON public.store_headlines
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Orders and customer records are private table data. Customer access remains
-- through the existing phone-number RPC contract until a new verification flow
-- is approved by the owner.
CREATE POLICY orders_admin_all ON public.orders
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY customers_admin_all ON public.customers
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Public users may submit a product request, but may not read, update or delete
-- other customers' requests. Admins retain full management access.
CREATE POLICY product_requests_public_insert ON public.product_requests
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY product_requests_admin_all ON public.product_requests
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY vercel_quota_logs_admin_all ON public.vercel_quota_logs
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- admin_users is queried only inside the SECURITY DEFINER is_admin() helper.
-- No direct anon/authenticated table policy is intentionally created.

-- ---------------------------------------------------------------------------
-- 4. Table privileges. Column-level SELECT allows the invoker views to work
-- without granting public access to internal HPP, admin PIN or auth-code fields.
-- ---------------------------------------------------------------------------

REVOKE ALL ON TABLE
  public.admin_users,
  public.bundles,
  public.customers,
  public.headlines,
  public.orders,
  public.period_discounts,
  public.product_requests,
  public.products,
  public.store_headlines,
  public.store_settings,
  public.tebus_murah,
  public.vercel_quota_logs,
  public.vouchers
FROM PUBLIC, anon, authenticated;

-- Admin table access is still restricted by the policies above.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.bundles,
  public.customers,
  public.headlines,
  public.orders,
  public.period_discounts,
  public.product_requests,
  public.products,
  public.store_headlines,
  public.store_settings,
  public.tebus_murah,
  public.vercel_quota_logs,
  public.vouchers
TO authenticated;

-- Order rows are read-only from the browser. All order mutations must go
-- through the guarded SECURITY DEFINER transaction RPCs.
REVOKE INSERT, UPDATE, DELETE ON TABLE public.orders FROM authenticated;
GRANT SELECT ON TABLE public.orders TO authenticated;

-- Safe columns required by public SECURITY INVOKER catalogue views.
GRANT SELECT (id, name, price, promo_price, stock, points, tier_prices, variants, image_url, img_fit, img_height, created_at)
  ON public.products TO anon;
GRANT SELECT (id, theme, product_1_id, product_2_id, product_3_id, product_4_id, product_5_id,
  original_price, promo_price, image_url, start_date, end_date, created_at, name, bundle_price, items_public, is_active)
  ON public.bundles TO anon;
GRANT SELECT (id, product_id, product_name, normal_price, tebus_price, min_spend, image_url,
  start_date, end_date, created_at, max_qty, allow_multiple, is_active)
  ON public.tebus_murah TO anon;
GRANT SELECT (id, code, name, discount_amount, min_spend, max_uses, used_count, created_at,
  discount_type, discount_value, quota, is_active)
  ON public.vouchers TO anon;
GRANT SELECT (id, store_name, tagline, logo_url, wa_admin, bank_accounts, point_value, created_at,
  point_value_rupiah, point_min_spend, point_earn_amount, points_enabled, store_address)
  ON public.store_settings TO anon;

-- Simple public content tables contain only display-safe columns.
GRANT SELECT ON public.headlines, public.period_discounts, public.store_headlines TO anon;
GRANT INSERT ON public.product_requests TO anon;

GRANT SELECT ON
  public.public_products,
  public.public_bundles,
  public.public_tebus_murah,
  public.public_vouchers,
  public.public_store_settings
TO anon;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- is_admin() is a boolean authorization helper, not a public table-data endpoint.
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

COMMIT;

-- Post-migration verification (run separately after applying):
-- 1. Supabase security advisor should no longer report public ALL policies.
-- 2. Verify all five public_* views have reloptions containing security_invoker=true.
-- 3. Verify anon can SELECT public_* views but cannot SELECT orders/customers.
-- 4. Verify anon can INSERT product_requests but cannot SELECT/update/delete them.
-- 5. Verify authenticated non-admin users cannot manage tables; admins can.
-- 6. Verify bundles.items_public contains no 'hpp', 'admin_pin' or auth-code fields.
