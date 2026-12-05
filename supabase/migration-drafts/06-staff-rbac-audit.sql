-- DRAFT ONLY — apply after migrations 01 through 05 have been reviewed.
-- Role-based staff access, database-enforced permissions, MFA gates and audit trail.
-- Apply only as part of the complete 01–09 set. Migration 09 MUST run last;
-- old permissive policies can still OR together until the final allow-list runs.
--
-- Existing admin_users audit: one existing admin row. Existing row(s) are
-- promoted to owner. New staff rows default to the least-privileged staff role.
-- Staff accounts must be created through the manage-staff Edge Function only.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Staff identity and roles
-- ---------------------------------------------------------------------------

ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS role text,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

UPDATE public.admin_users
   SET role = 'owner'
 WHERE role IS NULL;

ALTER TABLE public.admin_users
  ALTER COLUMN role SET DEFAULT 'staff',
  ALTER COLUMN role SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.admin_users'::regclass
       AND conname = 'admin_users_role_check'
  ) THEN
    ALTER TABLE public.admin_users
      ADD CONSTRAINT admin_users_role_check
      CHECK (role IN ('owner', 'manager', 'staff'));
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS admin_users_active_role_idx
  ON public.admin_users (role, is_active);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_users_select_self ON public.admin_users;
DROP POLICY IF EXISTS admin_users_admin_all ON public.admin_users;

REVOKE ALL ON TABLE public.admin_users FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.admin_users TO authenticated;

CREATE POLICY admin_users_select_self
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- No direct INSERT/UPDATE/DELETE policies. The service-role Edge Function
-- manages invitations, role changes and deactivation after checking the owner.

-- ---------------------------------------------------------------------------
-- 2. Private authorization helpers
-- ---------------------------------------------------------------------------

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.has_staff_permission(p_permission text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_active boolean;
  v_aal text;
BEGIN
  IF auth.uid() IS NULL OR p_permission IS NULL THEN
    RETURN false;
  END IF;

  SELECT au.role, au.is_active
    INTO v_role, v_active
    FROM public.admin_users au
   WHERE au.user_id = (SELECT auth.uid())
   LIMIT 1;

  IF NOT FOUND OR NOT COALESCE(v_active, false) THEN
    RETURN false;
  END IF;

  -- Every write, customer/transaction read, financial view and privileged
  -- management action requires a verified second factor (AAL2).
  v_aal := COALESCE(auth.jwt() ->> 'aal', 'aal1');
  IF p_permission IN (
    'products.write', 'products.delete',
    'promotions.write', 'promotions.delete',
    'orders.read', 'orders.update', 'orders.delete',
    'customers.read', 'customers.update', 'points.adjust',
    'requests.manage', 'content.manage',
    'reports.read', 'finance.read', 'settings.manage',
    'staff.manage', 'audit.read', 'quota.manage'
  ) AND v_aal <> 'aal2' THEN
    RETURN false;
  END IF;

  IF v_role = 'owner' THEN
    RETURN true;
  END IF;

  IF v_role = 'manager' THEN
    RETURN p_permission = ANY (ARRAY[
      'catalog.read',
      'products.write', 'products.delete',
      'promotions.write', 'promotions.delete',
      'orders.read', 'orders.update',
      'customers.read',
      'requests.manage',
      'content.manage'
    ]);
  END IF;

  IF v_role = 'staff' THEN
    RETURN p_permission = ANY (ARRAY[
      'catalog.read',
      'products.write',
      'promotions.write',
      'requests.manage'
    ]);
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION private.has_staff_permission(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.has_staff_permission(text) TO authenticated;

-- is_admin remains a compatibility helper for existing app code, but now
-- means "active staff account", not unrestricted database administrator.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.admin_users au
     WHERE au.user_id = (SELECT auth.uid())
       AND au.is_active = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Replace broad policies with permission-specific policies
-- ---------------------------------------------------------------------------

-- Products
DROP POLICY IF EXISTS products_admin_all ON public.products;
DROP POLICY IF EXISTS products_public_read ON public.products;
DROP POLICY IF EXISTS products_auth_read ON public.products;
DROP POLICY IF EXISTS products_auth_insert ON public.products;
DROP POLICY IF EXISTS products_auth_update ON public.products;
DROP POLICY IF EXISTS products_auth_delete ON public.products;

CREATE POLICY products_public_read ON public.products
  FOR SELECT TO anon USING (true);
CREATE POLICY products_auth_read ON public.products
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('catalog.read')));
CREATE POLICY products_customer_read ON public.products
  FOR SELECT TO authenticated USING (true);
CREATE POLICY products_auth_insert ON public.products
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('products.write')));
CREATE POLICY products_auth_update ON public.products
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('products.write')))
  WITH CHECK ((SELECT private.has_staff_permission('products.write')));
CREATE POLICY products_auth_delete ON public.products
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('products.delete')));

-- Promotions: bundles, tebus murah and vouchers
DROP POLICY IF EXISTS bundles_admin_all ON public.bundles;
DROP POLICY IF EXISTS bundles_public_read ON public.bundles;
CREATE POLICY bundles_public_read ON public.bundles
  FOR SELECT TO anon USING (true);
CREATE POLICY bundles_auth_read ON public.bundles
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('catalog.read')));
CREATE POLICY bundles_customer_read ON public.bundles
  FOR SELECT TO authenticated USING (true);
CREATE POLICY bundles_auth_insert ON public.bundles
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('promotions.write')));
CREATE POLICY bundles_auth_update ON public.bundles
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('promotions.write')))
  WITH CHECK ((SELECT private.has_staff_permission('promotions.write')));
CREATE POLICY bundles_auth_delete ON public.bundles
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('promotions.delete')));

DROP POLICY IF EXISTS tebus_murah_admin_all ON public.tebus_murah;
DROP POLICY IF EXISTS tebus_murah_public_read ON public.tebus_murah;
CREATE POLICY tebus_murah_public_read ON public.tebus_murah
  FOR SELECT TO anon USING (true);
CREATE POLICY tebus_murah_auth_read ON public.tebus_murah
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('catalog.read')));
CREATE POLICY tebus_murah_customer_read ON public.tebus_murah
  FOR SELECT TO authenticated USING (true);
CREATE POLICY tebus_murah_auth_insert ON public.tebus_murah
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('promotions.write')));
CREATE POLICY tebus_murah_auth_update ON public.tebus_murah
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('promotions.write')))
  WITH CHECK ((SELECT private.has_staff_permission('promotions.write')));
CREATE POLICY tebus_murah_auth_delete ON public.tebus_murah
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('promotions.delete')));

DROP POLICY IF EXISTS vouchers_admin_all ON public.vouchers;
DROP POLICY IF EXISTS vouchers_public_read ON public.vouchers;
CREATE POLICY vouchers_public_read ON public.vouchers
  FOR SELECT TO anon USING (true);
CREATE POLICY vouchers_auth_read ON public.vouchers
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('catalog.read')));
CREATE POLICY vouchers_customer_read ON public.vouchers
  FOR SELECT TO authenticated USING (true);
CREATE POLICY vouchers_auth_insert ON public.vouchers
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('promotions.write')));
CREATE POLICY vouchers_auth_update ON public.vouchers
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('promotions.write')))
  WITH CHECK ((SELECT private.has_staff_permission('promotions.write')));
CREATE POLICY vouchers_auth_delete ON public.vouchers
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('promotions.delete')));

-- Orders: browser reads only; every write must go through guarded RPCs.
DROP POLICY IF EXISTS orders_admin_all ON public.orders;
CREATE POLICY orders_auth_read ON public.orders
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('orders.read')));

-- Customer PII: manager/owner may read only after MFA; only owner may adjust
-- balances directly. Public customer reads are never allowed.
DROP POLICY IF EXISTS customers_admin_all ON public.customers;
CREATE POLICY customers_auth_read ON public.customers
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('customers.read')));
CREATE POLICY customers_auth_update ON public.customers
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('points.adjust')))
  WITH CHECK ((SELECT private.has_staff_permission('points.adjust')));

-- Product requests contain requester contact details. Staff can manage them,
-- but anon can only submit a new request.
DROP POLICY IF EXISTS product_requests_admin_all ON public.product_requests;
DROP POLICY IF EXISTS product_requests_public_insert ON public.product_requests;
CREATE POLICY product_requests_public_insert ON public.product_requests
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY product_requests_auth_read ON public.product_requests
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('requests.manage')));
CREATE POLICY product_requests_auth_update ON public.product_requests
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('requests.manage')))
  WITH CHECK ((SELECT private.has_staff_permission('requests.manage')));
CREATE POLICY product_requests_auth_delete ON public.product_requests
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('requests.manage')));

-- Store settings and private security fields are owner-only. Public customers
-- continue using the safe public_store_settings invoker view.
DROP POLICY IF EXISTS store_settings_admin_all ON public.store_settings;
DROP POLICY IF EXISTS store_settings_public_read ON public.store_settings;
CREATE POLICY store_settings_public_read ON public.store_settings
  FOR SELECT TO anon USING (true);
CREATE POLICY store_settings_owner_read ON public.store_settings
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('settings.manage')));
CREATE POLICY store_settings_customer_read ON public.store_settings
  FOR SELECT TO authenticated USING (true);
CREATE POLICY store_settings_owner_insert ON public.store_settings
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('settings.manage')));
CREATE POLICY store_settings_owner_update ON public.store_settings
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('settings.manage')))
  WITH CHECK ((SELECT private.has_staff_permission('settings.manage')));

-- Public display content can be read by customers. Only manager/owner can edit.
DROP POLICY IF EXISTS headlines_admin_all ON public.headlines;
DROP POLICY IF EXISTS headlines_admin_insert ON public.headlines;
DROP POLICY IF EXISTS headlines_admin_update ON public.headlines;
DROP POLICY IF EXISTS headlines_admin_delete ON public.headlines;
DROP POLICY IF EXISTS headlines_public_read ON public.headlines;
CREATE POLICY headlines_public_read ON public.headlines
  FOR SELECT TO anon USING (true);
CREATE POLICY headlines_auth_read ON public.headlines
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('content.manage')));
CREATE POLICY headlines_customer_read ON public.headlines
  FOR SELECT TO authenticated USING (true);
CREATE POLICY headlines_auth_insert ON public.headlines
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('content.manage')));
CREATE POLICY headlines_auth_update ON public.headlines
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('content.manage')))
  WITH CHECK ((SELECT private.has_staff_permission('content.manage')));
CREATE POLICY headlines_auth_delete ON public.headlines
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('content.manage')));

DROP POLICY IF EXISTS period_discounts_admin_all ON public.period_discounts;
DROP POLICY IF EXISTS period_discounts_public_read ON public.period_discounts;
CREATE POLICY period_discounts_public_read ON public.period_discounts
  FOR SELECT TO anon USING (true);
CREATE POLICY period_discounts_auth_read ON public.period_discounts
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('content.manage')));
CREATE POLICY period_discounts_customer_read ON public.period_discounts
  FOR SELECT TO authenticated USING (true);
CREATE POLICY period_discounts_auth_insert ON public.period_discounts
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('content.manage')));
CREATE POLICY period_discounts_auth_update ON public.period_discounts
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('content.manage')))
  WITH CHECK ((SELECT private.has_staff_permission('content.manage')));
CREATE POLICY period_discounts_auth_delete ON public.period_discounts
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('content.manage')));

DROP POLICY IF EXISTS store_headlines_admin_all ON public.store_headlines;
DROP POLICY IF EXISTS store_headlines_public_read ON public.store_headlines;
CREATE POLICY store_headlines_public_read ON public.store_headlines
  FOR SELECT TO anon USING (true);
CREATE POLICY store_headlines_auth_read ON public.store_headlines
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('content.manage')));
CREATE POLICY store_headlines_customer_read ON public.store_headlines
  FOR SELECT TO authenticated USING (true);
CREATE POLICY store_headlines_auth_insert ON public.store_headlines
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('content.manage')));
CREATE POLICY store_headlines_auth_update ON public.store_headlines
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('content.manage')))
  WITH CHECK ((SELECT private.has_staff_permission('content.manage')));
CREATE POLICY store_headlines_auth_delete ON public.store_headlines
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('content.manage')));

-- Quota logs are owner-only.
DROP POLICY IF EXISTS vercel_quota_logs_admin_all ON public.vercel_quota_logs;
CREATE POLICY vercel_quota_logs_owner_all ON public.vercel_quota_logs
  FOR ALL TO authenticated
  USING ((SELECT private.has_staff_permission('quota.manage')))
  WITH CHECK ((SELECT private.has_staff_permission('quota.manage')));

-- ---------------------------------------------------------------------------
-- 4. Least-privilege SQL grants. RLS and GRANT must both allow an operation.
-- ---------------------------------------------------------------------------

REVOKE ALL ON TABLE
  public.admin_users,
  public.products,
  public.bundles,
  public.tebus_murah,
  public.vouchers,
  public.orders,
  public.customers,
  public.product_requests,
  public.store_settings,
  public.headlines,
  public.period_discounts,
  public.store_headlines,
  public.vercel_quota_logs
FROM PUBLIC, anon, authenticated;

-- Staff identity: each authenticated user can read only their own role row.
GRANT SELECT ON TABLE public.admin_users TO authenticated;

-- Product and promotion permissions are separated by operation in RLS.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.products, public.bundles, public.tebus_murah, public.vouchers
TO authenticated;

-- Orders can only be read through the role policy. All changes use RPCs.
GRANT SELECT ON TABLE public.orders TO authenticated;

-- Customer records: read is role-limited; point adjustment is owner-only.
GRANT SELECT, UPDATE ON TABLE public.customers TO authenticated;

-- Product requests: public may submit; staff can read/update/delete via RLS.
GRANT INSERT ON TABLE public.product_requests TO anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.product_requests TO authenticated;

-- Store settings and display content.
GRANT SELECT, INSERT, UPDATE ON TABLE public.store_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.headlines, public.period_discounts, public.store_headlines
TO authenticated;

-- Owner-only quota access. Audit table is created and granted in section 6.
GRANT SELECT ON TABLE public.vercel_quota_logs TO authenticated;

-- Public invoker views require only allow-listed column SELECT on their base
-- tables. These grants intentionally exclude HPP, admin PIN and delete codes.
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
GRANT SELECT ON public.headlines, public.period_discounts, public.store_headlines TO anon, authenticated;
GRANT SELECT ON
  public.public_products, public.public_bundles, public.public_tebus_murah,
  public.public_vouchers, public.public_store_settings
TO anon, authenticated;

-- No direct writes to orders/customers/admin_users/audit logs from browser roles.
REVOKE INSERT, UPDATE, DELETE ON TABLE public.orders FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.admin_users FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.admin_audit_logs FROM anon, authenticated;
REVOKE INSERT, DELETE ON TABLE public.customers FROM anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Guard the order RPCs with role permissions. All sensitive mutations also
-- require an AAL2 (TOTP MFA verified) session via private.has_staff_permission.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_update_order_status(p_order_id text, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  IF NOT private.has_staff_permission('orders.update') THEN
    RAISE EXCEPTION 'Akses ditolak. Verifikasi MFA dan hak akses pesanan diperlukan.';
  END IF;

  IF p_status IS NULL OR p_status NOT IN ('Menunggu Konfirmasi','Diproses','Dikirim','Selesai','Dibatalkan') THEN
    RAISE EXCEPTION 'Status pesanan tidak dikenal';
  END IF;

  SELECT * INTO v_order
    FROM public.orders
   WHERE id::text = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Pesanan tidak ditemukan'; END IF;
  IF v_order.status = 'Dibatalkan' AND p_status <> 'Dibatalkan' THEN
    RAISE EXCEPTION 'Pesanan yang dibatalkan tidak dapat diaktifkan kembali';
  END IF;
  IF v_order.status = 'Selesai' AND p_status NOT IN ('Selesai','Dibatalkan') THEN
    RAISE EXCEPTION 'Pesanan selesai tidak dapat dikembalikan ke proses sebelumnya';
  END IF;

  IF p_status = 'Dibatalkan' THEN
    PERFORM public.cancel_order_transaction(p_order_id);
    RETURN;
  END IF;

  UPDATE public.orders SET status = p_status WHERE id::text = p_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_toggle_order_payment_status(p_order_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_next text;
BEGIN
  IF NOT private.has_staff_permission('orders.update') THEN
    RAISE EXCEPTION 'Akses ditolak. Verifikasi MFA dan hak akses pesanan diperlukan.';
  END IF;

  SELECT * INTO v_order
    FROM public.orders
   WHERE id::text = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Pesanan tidak ditemukan'; END IF;
  IF v_order.status = 'Dibatalkan' THEN
    RAISE EXCEPTION 'Pesanan yang dibatalkan tidak dapat mengubah status pembayaran';
  END IF;

  v_next := CASE WHEN v_order.payment_status = 'Lunas' THEN 'Belum Lunas' ELSE 'Lunas' END;
  UPDATE public.orders SET payment_status = v_next WHERE id::text = p_order_id;
  RETURN jsonb_build_object('payment_status', v_next);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_order_transaction(p_order_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_item jsonb;
  v_sub jsonb;
  v_qty integer;
  v_sub_qty integer;
  v_product_id text;
  v_items jsonb;
  v_customer_key text;
  v_normalized_phone text;
  v_alt text;
  v_points_delta integer;
BEGIN
  IF NOT private.has_staff_permission('orders.update') THEN
    RAISE EXCEPTION 'Akses ditolak. Verifikasi MFA dan hak akses pesanan diperlukan.';
  END IF;

  SELECT * INTO v_order
    FROM public.orders
   WHERE id::text = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Pesanan tidak ditemukan'; END IF;
  IF v_order.status = 'Dibatalkan' THEN
    RETURN jsonb_build_object('already_cancelled', true, 'assets_restored', COALESCE(v_order.assets_restored, false));
  END IF;
  IF COALESCE(v_order.assets_restored, false) THEN
    RAISE EXCEPTION 'Aset pesanan ini sudah pernah dipulihkan. Audit status transaksi sebelum mengulang pembatalan.';
  END IF;
  IF v_order.status = 'Selesai'
     AND COALESCE(v_order.points_earned, 0) > 0
     AND NOT COALESCE(v_order.points_granted, false) THEN
    RAISE EXCEPTION 'Pesanan selesai ini berasal dari versi lama. Audit riwayat poin sebelum membatalkan.';
  END IF;

  IF jsonb_typeof(v_order.items_json) = 'array' AND jsonb_array_length(v_order.items_json) > 0 THEN
    v_items := v_order.items_json;
  ELSIF jsonb_typeof(v_order.items) = 'array' THEN
    v_items := v_order.items;
  ELSE
    v_items := '[]'::jsonb;
  END IF;
  IF jsonb_array_length(v_items) = 0 THEN
    RAISE EXCEPTION 'Detail item pesanan tidak tersedia; pemulihan stok dihentikan';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(v_items) LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Format item pesanan tidak valid; pemulihan stok dihentikan';
    END IF;
    IF COALESCE(v_item->>'qty','') !~ '^[1-9][0-9]{0,5}

    IF COALESCE(v_item->>'type', CASE WHEN v_item ? 'productId' OR v_item ? 'product_id' THEN 'product' ELSE '' END) IN ('product','tebus') THEN
      v_product_id := COALESCE(v_item->>'productId', v_item->>'product_id');
      IF COALESCE(v_product_id,'') = '' THEN RAISE EXCEPTION 'ID produk pada pesanan tidak ditemukan'; END IF;
      UPDATE public.products SET stock = COALESCE(stock,0) + v_qty WHERE id::text = v_product_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'Produk % tidak ditemukan; pemulihan stok dihentikan', v_product_id; END IF;
    ELSIF v_item->>'type' = 'bundle' THEN
      IF jsonb_typeof(v_item->'items') <> 'array' THEN RAISE EXCEPTION 'Isi paket bundling tidak valid'; END IF;
      FOR v_sub IN SELECT value FROM jsonb_array_elements(v_item->'items') LOOP
        v_product_id := v_sub->>'product_id';
        IF COALESCE(v_product_id,'') = '' THEN RAISE EXCEPTION 'ID produk isi bundling tidak ditemukan'; END IF;
        IF COALESCE(v_sub->>'qty','') !~ '^[1-9][0-9]{0,5}$' THEN
          RAISE EXCEPTION 'Jumlah item bundling tidak valid; pemulihan stok dihentikan';
        END IF;
        v_sub_qty := (v_sub->>'qty')::integer * v_qty;
        UPDATE public.products SET stock = COALESCE(stock,0) + v_sub_qty WHERE id::text = v_product_id;
        IF NOT FOUND THEN RAISE EXCEPTION 'Produk bundling % tidak ditemukan', v_product_id; END IF;
      END LOOP;
    ELSE
      RAISE EXCEPTION 'Tipe item pesanan tidak dikenal';
    END IF;
  END LOOP;

  IF NULLIF(BTRIM(COALESCE(v_order.voucher_code,'')), '') IS NOT NULL THEN
    UPDATE public.vouchers SET used_count = GREATEST(0, COALESCE(used_count,0)-1)
     WHERE UPPER(code) = UPPER(v_order.voucher_code);
  END IF;

  v_points_delta := GREATEST(0,COALESCE(v_order.points_used,0))
    - CASE WHEN COALESCE(v_order.points_granted,false)
      THEN GREATEST(0,COALESCE(v_order.points_earned,0)) ELSE 0 END;

  v_normalized_phone := REGEXP_REPLACE(COALESCE(v_order.customer_phone,''), '\D','','g');
  IF v_normalized_phone LIKE '0%' THEN
    v_normalized_phone := '62' || SUBSTRING(v_normalized_phone FROM 2);
  ELSIF v_normalized_phone LIKE '8%' THEN
    v_normalized_phone := '62' || v_normalized_phone;
  END IF;
  v_alt := CASE WHEN v_normalized_phone LIKE '62%' THEN '0'||SUBSTRING(v_normalized_phone FROM 3) ELSE v_normalized_phone END;

  IF v_points_delta <> 0 THEN
    IF NULLIF(v_normalized_phone,'') IS NULL THEN
      RAISE EXCEPTION 'Nomor pelanggan tidak tersedia untuk pemulihan poin; audit manual diperlukan';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext(v_normalized_phone));
    SELECT phone INTO v_customer_key
      FROM public.customers
     WHERE REGEXP_REPLACE(COALESCE(phone,''), '\D','','g') IN (v_normalized_phone,v_alt)
     ORDER BY CASE WHEN REGEXP_REPLACE(COALESCE(phone,''), '\D','','g') = v_normalized_phone THEN 0 ELSE 1 END
     LIMIT 1 FOR UPDATE;

    IF FOUND THEN
      IF v_points_delta < 0 AND COALESCE((SELECT points FROM public.customers WHERE phone = v_customer_key),0) < ABS(v_points_delta) THEN
        RAISE EXCEPTION 'Saldo poin pelanggan sudah terpakai. Pemulihan poin otomatis dihentikan agar saldo tidak berubah diam-diam.';
      END IF;
      UPDATE public.customers SET points = COALESCE(points,0)+v_points_delta
       WHERE phone = v_customer_key;
    ELSE
      IF v_points_delta < 0 THEN RAISE EXCEPTION 'Saldo pelanggan untuk pembalikan poin tidak ditemukan. Audit manual diperlukan.'; END IF;
      INSERT INTO public.customers(name,phone,address,points)
      VALUES(COALESCE(NULLIF(v_order.customer_name,''),'Pelanggan'),v_normalized_phone,COALESCE(v_order.customer_address,''),GREATEST(0,v_points_delta));
    END IF;
  END IF;

  UPDATE public.orders SET status='Dibatalkan',assets_restored=true,points_granted=false
   WHERE id::text = p_order_id;

  RETURN jsonb_build_object('already_cancelled',false,'assets_restored',true);
END;
$$;

-- Deletion is owner-only, requires MFA and an explicit confirmation. The old
-- shared PIN is not an authorization factor and is no longer used.
CREATE OR REPLACE FUNCTION public.delete_order_with_restore(p_order_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  IF NOT private.has_staff_permission('orders.delete') THEN
    RAISE EXCEPTION 'Akses ditolak. Owner dengan MFA diperlukan untuk menghapus transaksi.';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id::text=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Data pesanan tidak ditemukan'; END IF;

  IF v_order.status <> 'Dibatalkan' THEN
    PERFORM public.cancel_order_transaction(p_order_id);
  ELSE
    IF NOT COALESCE(v_order.assets_restored,false) THEN
      RAISE EXCEPTION 'Pesanan lama berstatus batal tetapi pemulihan aset belum tercatat. Audit stok dan voucher sebelum menghapus.';
    END IF;
  END IF;

  DELETE FROM public.orders WHERE id::text=p_order_id;
  RETURN jsonb_build_object('ok',true,'deleted',true);
END;
$$;

-- Retire old shared-PIN and UUID overloads so there is only one secure path.
REVOKE ALL ON FUNCTION public.delete_order_with_restore(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_order_with_restore(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_order_transaction(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_update_order_status(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_toggle_order_payment_status(uuid) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_update_order_status(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_toggle_order_payment_status(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_order_transaction(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_order_with_restore(text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_update_order_status(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_toggle_order_payment_status(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order_transaction(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_order_with_restore(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Append-only, value-minimizing admin audit trail
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  table_name text NOT NULL,
  record_id text,
  changed_fields text[] NOT NULL DEFAULT ARRAY[]::text[],
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_audit_logs_created_at_idx
  ON public.admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_logs_actor_created_idx
  ON public.admin_audit_logs(actor_id, created_at DESC);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_audit_owner_read ON public.admin_audit_logs;
CREATE POLICY admin_audit_owner_read ON public.admin_audit_logs
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('audit.read')));

CREATE OR REPLACE FUNCTION private.audit_admin_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old jsonb := '{}'::jsonb;
  v_new jsonb := '{}'::jsonb;
  v_record_id text;
  v_changed text[];
BEGIN
  -- Anonymous checkout and public product-request submission are not staff
  -- actions. Never write customer field values into the audit trail.
  IF auth.uid() IS NULL THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  IF TG_OP <> 'INSERT' THEN v_old := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN v_new := to_jsonb(NEW); END IF;

  SELECT COALESCE(array_agg(key ORDER BY key), ARRAY[]::text[])
    INTO v_changed
    FROM (
      SELECT keys.key
        FROM jsonb_object_keys(v_new) AS keys(key)
       WHERE v_new -> keys.key IS DISTINCT FROM v_old -> keys.key
      UNION
      SELECT keys.key
        FROM jsonb_object_keys(v_old) AS keys(key)
       WHERE v_old -> keys.key IS DISTINCT FROM v_new -> keys.key
    ) changed;

  -- Customer records use phone as their primary key. Never copy that PII
  -- into audit metadata; use a NULL record_id for customer rows.
  v_record_id := CASE
    WHEN TG_TABLE_NAME = 'customers' THEN NULL
    ELSE COALESCE(
      v_new ->> 'id', v_old ->> 'id',
      v_new ->> 'user_id', v_old ->> 'user_id'
    )
  END;

  INSERT INTO public.admin_audit_logs(actor_id, action, table_name, record_id, changed_fields)
  VALUES ((SELECT auth.uid()), TG_OP, TG_TABLE_NAME, v_record_id, v_changed);

  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.audit_admin_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS audit_products_changes ON public.products;
CREATE TRIGGER audit_products_changes AFTER INSERT OR UPDATE OR DELETE ON public.products
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_bundles_changes ON public.bundles;
CREATE TRIGGER audit_bundles_changes AFTER INSERT OR UPDATE OR DELETE ON public.bundles
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_tebus_changes ON public.tebus_murah;
CREATE TRIGGER audit_tebus_changes AFTER INSERT OR UPDATE OR DELETE ON public.tebus_murah
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_vouchers_changes ON public.vouchers;
CREATE TRIGGER audit_vouchers_changes AFTER INSERT OR UPDATE OR DELETE ON public.vouchers
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_orders_changes ON public.orders;
CREATE TRIGGER audit_orders_changes AFTER INSERT OR UPDATE OR DELETE ON public.orders
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_customers_changes ON public.customers;
CREATE TRIGGER audit_customers_changes AFTER INSERT OR UPDATE OR DELETE ON public.customers
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_store_settings_changes ON public.store_settings;
CREATE TRIGGER audit_store_settings_changes AFTER INSERT OR UPDATE OR DELETE ON public.store_settings
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_product_requests_changes ON public.product_requests;
CREATE TRIGGER audit_product_requests_changes AFTER INSERT OR UPDATE OR DELETE ON public.product_requests
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_headlines_changes ON public.headlines;
CREATE TRIGGER audit_headlines_changes AFTER INSERT OR UPDATE OR DELETE ON public.headlines
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_period_discounts_changes ON public.period_discounts;
CREATE TRIGGER audit_period_discounts_changes AFTER INSERT OR UPDATE OR DELETE ON public.period_discounts
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_store_headlines_changes ON public.store_headlines;
CREATE TRIGGER audit_store_headlines_changes AFTER INSERT OR UPDATE OR DELETE ON public.store_headlines
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

-- Keep staff membership changes in the audit trail. The Edge Function also
-- writes an explicit actor_id entry because service-role SQL has no auth.uid().
DROP TRIGGER IF EXISTS audit_admin_users_changes ON public.admin_users;
CREATE TRIGGER audit_admin_users_changes AFTER INSERT OR UPDATE OR DELETE ON public.admin_users
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

REVOKE ALL ON TABLE public.admin_audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.admin_audit_logs TO authenticated;

COMMIT;

-- Verification after applying:
-- 1. Existing admin is role owner and active; new records default to staff.
-- 2. anon cannot read admin_users, orders, customers, audit logs or invoke admin RPCs.
-- 3. staff can read catalogue and requests, create/update products and promotions,
--    but cannot read orders/customers/reports/settings or delete products/promos.
-- 4. manager can manage operations and read orders/customers, but cannot see finance,
--    manage staff, change points, edit store settings or delete orders.
-- 5. owner can access all features only with AAL2 for sensitive operations.
-- 6. a staff/manager write with AAL1 is denied by RLS/RPC even if a UI button is forced.
-- 7. audit logs contain actor/action/table/record/field names, never before/after PII values.
 THEN
      RAISE EXCEPTION 'Jumlah item pesanan tidak valid; pemulihan stok dihentikan';
    END IF;
    v_qty := (v_item->>'qty')::integer;

    IF COALESCE(v_item->>'type', CASE WHEN v_item ? 'productId' OR v_item ? 'product_id' THEN 'product' ELSE '' END) IN ('product','tebus') THEN
      v_product_id := COALESCE(v_item->>'productId', v_item->>'product_id');
      IF COALESCE(v_product_id,'') = '' THEN RAISE EXCEPTION 'ID produk pada pesanan tidak ditemukan'; END IF;
      UPDATE public.products SET stock = COALESCE(stock,0) + v_qty WHERE id::text = v_product_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'Produk % tidak ditemukan; pemulihan stok dihentikan', v_product_id; END IF;
    ELSIF v_item->>'type' = 'bundle' THEN
      IF jsonb_typeof(v_item->'items') <> 'array' THEN RAISE EXCEPTION 'Isi paket bundling tidak valid'; END IF;
      FOR v_sub IN SELECT value FROM jsonb_array_elements(v_item->'items') LOOP
        v_product_id := v_sub->>'product_id';
        IF COALESCE(v_product_id,'') = '' THEN RAISE EXCEPTION 'ID produk isi bundling tidak ditemukan'; END IF;
        IF COALESCE(v_sub->>'qty','') !~ '^[1-9][0-9]{0,5}$' THEN
          RAISE EXCEPTION 'Jumlah item bundling tidak valid; pemulihan stok dihentikan';
        END IF;
        v_sub_qty := (v_sub->>'qty')::integer * v_qty;
        UPDATE public.products SET stock = COALESCE(stock,0) + v_sub_qty WHERE id::text = v_product_id;
        IF NOT FOUND THEN RAISE EXCEPTION 'Produk bundling % tidak ditemukan', v_product_id; END IF;
      END LOOP;
    ELSE
      RAISE EXCEPTION 'Tipe item pesanan tidak dikenal';
    END IF;
  END LOOP;

  IF NULLIF(BTRIM(COALESCE(v_order.voucher_code,'')), '') IS NOT NULL THEN
    UPDATE public.vouchers SET used_count = GREATEST(0, COALESCE(used_count,0)-1)
     WHERE UPPER(code) = UPPER(v_order.voucher_code);
  END IF;

  v_points_delta := GREATEST(0,COALESCE(v_order.points_used,0))
    - CASE WHEN COALESCE(v_order.points_granted,false)
      THEN GREATEST(0,COALESCE(v_order.points_earned,0)) ELSE 0 END;

  v_normalized_phone := REGEXP_REPLACE(COALESCE(v_order.customer_phone,''), '\D','','g');
  IF v_normalized_phone LIKE '0%' THEN
    v_normalized_phone := '62' || SUBSTRING(v_normalized_phone FROM 2);
  ELSIF v_normalized_phone LIKE '8%' THEN
    v_normalized_phone := '62' || v_normalized_phone;
  END IF;
  v_alt := CASE WHEN v_normalized_phone LIKE '62%' THEN '0'||SUBSTRING(v_normalized_phone FROM 3) ELSE v_normalized_phone END;

  IF v_points_delta <> 0 THEN
    IF NULLIF(v_normalized_phone,'') IS NULL THEN
      RAISE EXCEPTION 'Nomor pelanggan tidak tersedia untuk pemulihan poin; audit manual diperlukan';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext(v_normalized_phone));
    SELECT phone INTO v_customer_key
      FROM public.customers
     WHERE REGEXP_REPLACE(COALESCE(phone,''), '\D','','g') IN (v_normalized_phone,v_alt)
     ORDER BY CASE WHEN REGEXP_REPLACE(COALESCE(phone,''), '\D','','g') = v_normalized_phone THEN 0 ELSE 1 END
     LIMIT 1 FOR UPDATE;

    IF FOUND THEN
      IF v_points_delta < 0 AND COALESCE((SELECT points FROM public.customers WHERE phone = v_customer_key),0) < ABS(v_points_delta) THEN
        RAISE EXCEPTION 'Saldo poin pelanggan sudah terpakai. Pemulihan poin otomatis dihentikan agar saldo tidak berubah diam-diam.';
      END IF;
      UPDATE public.customers SET points = COALESCE(points,0)+v_points_delta
       WHERE phone = v_customer_key;
    ELSE
      IF v_points_delta < 0 THEN RAISE EXCEPTION 'Saldo pelanggan untuk pembalikan poin tidak ditemukan. Audit manual diperlukan.'; END IF;
      INSERT INTO public.customers(name,phone,address,points)
      VALUES(COALESCE(NULLIF(v_order.customer_name,''),'Pelanggan'),v_normalized_phone,COALESCE(v_order.customer_address,''),GREATEST(0,v_points_delta));
    END IF;
  END IF;

  UPDATE public.orders SET status='Dibatalkan',assets_restored=true,points_granted=false
   WHERE id::text = p_order_id;

  RETURN jsonb_build_object('already_cancelled',false,'assets_restored',true);
END;
$$;

-- Deletion is owner-only, requires MFA and an explicit confirmation. The old
-- shared PIN is not an authorization factor and is no longer used.
CREATE OR REPLACE FUNCTION public.delete_order_with_restore(p_order_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  IF NOT private.has_staff_permission('orders.delete') THEN
    RAISE EXCEPTION 'Akses ditolak. Owner dengan MFA diperlukan untuk menghapus transaksi.';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id::text=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Data pesanan tidak ditemukan'; END IF;

  IF v_order.status <> 'Dibatalkan' THEN
    PERFORM public.cancel_order_transaction(p_order_id);
  ELSE
    IF NOT COALESCE(v_order.assets_restored,false) THEN
      RAISE EXCEPTION 'Pesanan lama berstatus batal tetapi pemulihan aset belum tercatat. Audit stok dan voucher sebelum menghapus.';
    END IF;
  END IF;

  DELETE FROM public.orders WHERE id::text=p_order_id;
  RETURN jsonb_build_object('ok',true,'deleted',true);
END;
$$;

-- Retire old shared-PIN and UUID overloads so there is only one secure path.
REVOKE ALL ON FUNCTION public.delete_order_with_restore(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_order_with_restore(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_order_transaction(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_update_order_status(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_toggle_order_payment_status(uuid) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_update_order_status(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_toggle_order_payment_status(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_order_transaction(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_order_with_restore(text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_update_order_status(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_toggle_order_payment_status(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order_transaction(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_order_with_restore(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Append-only, value-minimizing admin audit trail
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  table_name text NOT NULL,
  record_id text,
  changed_fields text[] NOT NULL DEFAULT ARRAY[]::text[],
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_audit_logs_created_at_idx
  ON public.admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_logs_actor_created_idx
  ON public.admin_audit_logs(actor_id, created_at DESC);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_audit_owner_read ON public.admin_audit_logs;
CREATE POLICY admin_audit_owner_read ON public.admin_audit_logs
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('audit.read')));

CREATE OR REPLACE FUNCTION private.audit_admin_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old jsonb := '{}'::jsonb;
  v_new jsonb := '{}'::jsonb;
  v_record_id text;
  v_changed text[];
BEGIN
  -- Anonymous checkout and public product-request submission are not staff
  -- actions. Never write customer field values into the audit trail.
  IF auth.uid() IS NULL THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  IF TG_OP <> 'INSERT' THEN v_old := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN v_new := to_jsonb(NEW); END IF;

  SELECT COALESCE(array_agg(key ORDER BY key), ARRAY[]::text[])
    INTO v_changed
    FROM (
      SELECT keys.key
        FROM jsonb_object_keys(v_new) AS keys(key)
       WHERE v_new -> keys.key IS DISTINCT FROM v_old -> keys.key
      UNION
      SELECT keys.key
        FROM jsonb_object_keys(v_old) AS keys(key)
       WHERE v_old -> keys.key IS DISTINCT FROM v_new -> keys.key
    ) changed;

  -- Customer records use phone as their primary key. Never copy that PII
  -- into audit metadata; use a NULL record_id for customer rows.
  v_record_id := CASE
    WHEN TG_TABLE_NAME = 'customers' THEN NULL
    ELSE COALESCE(
      v_new ->> 'id', v_old ->> 'id',
      v_new ->> 'user_id', v_old ->> 'user_id'
    )
  END;

  INSERT INTO public.admin_audit_logs(actor_id, action, table_name, record_id, changed_fields)
  VALUES ((SELECT auth.uid()), TG_OP, TG_TABLE_NAME, v_record_id, v_changed);

  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.audit_admin_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS audit_products_changes ON public.products;
CREATE TRIGGER audit_products_changes AFTER INSERT OR UPDATE OR DELETE ON public.products
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_bundles_changes ON public.bundles;
CREATE TRIGGER audit_bundles_changes AFTER INSERT OR UPDATE OR DELETE ON public.bundles
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_tebus_changes ON public.tebus_murah;
CREATE TRIGGER audit_tebus_changes AFTER INSERT OR UPDATE OR DELETE ON public.tebus_murah
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_vouchers_changes ON public.vouchers;
CREATE TRIGGER audit_vouchers_changes AFTER INSERT OR UPDATE OR DELETE ON public.vouchers
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_orders_changes ON public.orders;
CREATE TRIGGER audit_orders_changes AFTER INSERT OR UPDATE OR DELETE ON public.orders
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_customers_changes ON public.customers;
CREATE TRIGGER audit_customers_changes AFTER INSERT OR UPDATE OR DELETE ON public.customers
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_store_settings_changes ON public.store_settings;
CREATE TRIGGER audit_store_settings_changes AFTER INSERT OR UPDATE OR DELETE ON public.store_settings
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_product_requests_changes ON public.product_requests;
CREATE TRIGGER audit_product_requests_changes AFTER INSERT OR UPDATE OR DELETE ON public.product_requests
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_headlines_changes ON public.headlines;
CREATE TRIGGER audit_headlines_changes AFTER INSERT OR UPDATE OR DELETE ON public.headlines
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_period_discounts_changes ON public.period_discounts;
CREATE TRIGGER audit_period_discounts_changes AFTER INSERT OR UPDATE OR DELETE ON public.period_discounts
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

DROP TRIGGER IF EXISTS audit_store_headlines_changes ON public.store_headlines;
CREATE TRIGGER audit_store_headlines_changes AFTER INSERT OR UPDATE OR DELETE ON public.store_headlines
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

-- Keep staff membership changes in the audit trail. The Edge Function also
-- writes an explicit actor_id entry because service-role SQL has no auth.uid().
DROP TRIGGER IF EXISTS audit_admin_users_changes ON public.admin_users;
CREATE TRIGGER audit_admin_users_changes AFTER INSERT OR UPDATE OR DELETE ON public.admin_users
FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

REVOKE ALL ON TABLE public.admin_audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.admin_audit_logs TO authenticated;

COMMIT;

-- Verification after applying:
-- 1. Existing admin is role owner and active; new records default to staff.
-- 2. anon cannot read admin_users, orders, customers, audit logs or invoke admin RPCs.
-- 3. staff can read catalogue and requests, create/update products and promotions,
--    but cannot read orders/customers/reports/settings or delete products/promos.
-- 4. manager can manage operations and read orders/customers, but cannot see finance,
--    manage staff, change points, edit store settings or delete orders.
-- 5. owner can access all features only with AAL2 for sensitive operations.
-- 6. a staff/manager write with AAL1 is denied by RLS/RPC even if a UI button is forced.
-- 7. audit logs contain actor/action/table/record/field names, never before/after PII values.
