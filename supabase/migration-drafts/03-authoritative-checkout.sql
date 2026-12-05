-- DRAFT ONLY — DO NOT APPLY TO PRODUCTION YET.
-- Requires migration drafts 01 and 02 to be reviewed and applied first.
--
-- Purpose:
-- - Recalculate prices, discounts, points and HPP from database rows.
-- - Lock inventory and promotion rows before committing an order.
-- - Reject insufficient stock, inactive promotions and invalid points.
-- - Make retries idempotent using orders.request_id.
-- - Preserve guest checkout (name + WhatsApp number); redeeming customer points
--   requires a verified phone Auth session after migration 07.
--
-- Existing production data is not rewritten by this migration. It only adds
-- indexes and replaces the checkout RPC used for new orders.

BEGIN;

-- Mark new orders with a trusted HPP snapshot. Existing orders remain version 0
-- and are intentionally not assigned a fabricated historical cost.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS finance_snapshot_version smallint NOT NULL DEFAULT 0;

-- The audit found no duplicate non-null request_id values.
CREATE UNIQUE INDEX IF NOT EXISTS orders_request_id_unique
  ON public.orders (request_id)
  WHERE request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS orders_customer_phone_created_at_idx
  ON public.orders (customer_phone, created_at DESC);

CREATE INDEX IF NOT EXISTS customers_phone_digits_idx
  ON public.customers ((regexp_replace(phone, '\D', '', 'g')));

CREATE INDEX IF NOT EXISTS vouchers_code_upper_idx
  ON public.vouchers (upper(code));

CREATE OR REPLACE FUNCTION public.submit_order_safe(p_order jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_cart jsonb;
  v_item jsonb;
  v_sub jsonb;
  v_bundle public.bundles%ROWTYPE;
  v_tebus public.tebus_murah%ROWTYPE;
  v_voucher public.vouchers%ROWTYPE;
  v_product public.products%ROWTYPE;

  v_bundle_ids bigint[] := ARRAY[]::bigint[];
  v_tebus_ids bigint[] := ARRAY[]::bigint[];
  v_id bigint;
  v_req record;

  v_required_stock jsonb := '{}'::jsonb;
  v_tebus_qty_map jsonb := '{}'::jsonb;
  v_required_qty integer;
  v_stock integer;

  v_product_id text;
  v_variant text;
  v_item_name text;
  v_qty integer;
  v_sub_qty integer;
  v_unit_price numeric;
  v_base_price numeric;
  v_tier_price numeric;
  v_line_total numeric;
  v_bundle_price numeric;
  v_bundle_points integer;
  v_bundle_hpp numeric;
  v_bundle_items_snapshot jsonb;
  v_items_snapshot jsonb := '[]'::jsonb;
  v_summary_parts text[] := ARRAY[]::text[];
  v_items_summary text;

  v_subtotal numeric := 0;
  v_eligible_subtotal numeric := 0;
  v_total_hpp numeric := 0;
  v_voucher_discount numeric := 0;
  v_points_discount numeric := 0;
  v_total_discount numeric := 0;
  v_total_amount numeric := 0;
  v_net_profit numeric := 0;
  v_points_earned integer := 0;
  v_points_used integer := 0;
  v_customer_points integer := 0;
  v_points_enabled boolean := true;
  v_point_value_rupiah numeric := 100;
  v_voucher_limit integer;
  v_discount_value numeric;

  v_voucher_code text;
  v_phone text;
  v_auth_phone text;
  v_alt_phone text;
  v_customer_key text;
  v_customer_name text;
  v_customer_address text;
  v_payment_method text;
  v_shipping_method text;
  v_note text;
  v_request_id uuid;
  v_order_code text;
  v_order_id text;
  v_existing_id text;
  v_existing_code text;
  v_existing_total numeric;
  v_now date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
  IF p_order IS NULL OR jsonb_typeof(p_order) <> 'object' THEN
    RAISE EXCEPTION 'Data pesanan tidak valid';
  END IF;

  v_cart := p_order->'items_json';
  IF COALESCE(jsonb_typeof(v_cart), 'null') <> 'array' THEN
    RAISE EXCEPTION 'Format keranjang belanja tidak valid';
  END IF;
  IF jsonb_array_length(v_cart) = 0 THEN
    RAISE EXCEPTION 'Keranjang belanja masih kosong';
  END IF;

  v_request_id := NULLIF(BTRIM(COALESCE(p_order->>'request_id', '')), '')::uuid;
  IF v_request_id IS NULL THEN
    RAISE EXCEPTION 'ID permintaan pesanan tidak tersedia. Muat ulang keranjang lalu coba kembali.';
  END IF;

  -- Serialize retries for the same request ID before touching stock or points.
  PERFORM pg_advisory_xact_lock(hashtext(v_request_id::text));

  SELECT id, order_code, total_amount
    INTO v_existing_id, v_existing_code, v_existing_total
    FROM public.orders
   WHERE request_id = v_request_id
   LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'order_id', v_existing_id,
      'order_code', v_existing_code,
      'total_amount', v_existing_total
    );
  END IF;

  v_customer_name := BTRIM(COALESCE(p_order->>'customer_name', ''));
  v_customer_address := BTRIM(COALESCE(p_order->>'customer_address', ''));
  v_phone := REGEXP_REPLACE(COALESCE(p_order->>'customer_phone', ''), '\D', '', 'g');

  IF v_phone LIKE '0%' THEN
    v_phone := '62' || SUBSTRING(v_phone FROM 2);
  ELSIF v_phone LIKE '8%' THEN
    v_phone := '62' || v_phone;
  END IF;

  IF v_customer_name = '' THEN
    RAISE EXCEPTION 'Nama pelanggan wajib diisi';
  END IF;
  IF LENGTH(v_phone) < 10 OR LENGTH(v_phone) > 15 THEN
    RAISE EXCEPTION 'Nomor WhatsApp tidak valid';
  END IF;
  IF v_customer_address = '' THEN
    RAISE EXCEPTION 'Alamat pengiriman wajib diisi';
  END IF;

  v_alt_phone := CASE
    WHEN v_phone LIKE '62%' THEN '0' || SUBSTRING(v_phone FROM 3)
    ELSE v_phone
  END;

  v_payment_method := COALESCE(NULLIF(BTRIM(p_order->>'payment_method'), ''), 'COD / Bayar di Tempat');
  v_shipping_method := COALESCE(NULLIF(BTRIM(p_order->>'shipping_method'), ''), '');
  v_note := COALESCE(p_order->>'note', '');
  v_order_code := COALESCE(
    NULLIF(BTRIM(p_order->>'order_code'), ''),
    'AM-' || UPPER(SUBSTRING(REPLACE(v_request_id::text, '-', '') FROM 1 FOR 10))
  );
  v_voucher_code := NULLIF(UPPER(BTRIM(COALESCE(p_order->>'voucher_code', ''))), '');

  -- Read point settings from the live store settings row.
  SELECT COALESCE(points_enabled, true),
         GREATEST(1, COALESCE(point_value_rupiah, 100))
    INTO v_points_enabled, v_point_value_rupiah
    FROM public.store_settings
   ORDER BY id
   LIMIT 1
   FOR SHARE;

  IF NOT FOUND THEN
    v_points_enabled := true;
    v_point_value_rupiah := 100;
  END IF;

  -- Lock voucher before validating its quota.
  IF v_voucher_code IS NOT NULL THEN
    SELECT *
      INTO v_voucher
      FROM public.vouchers
     WHERE UPPER(code) = v_voucher_code
     ORDER BY id
     LIMIT 1
     FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Kode voucher tidak ditemukan';
    END IF;
    IF COALESCE(v_voucher.is_active, true) = false THEN
      RAISE EXCEPTION 'Voucher sudah tidak aktif';
    END IF;
    IF v_voucher.start_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       AND v_now < v_voucher.start_date::date THEN
      RAISE EXCEPTION 'Voucher belum mulai berlaku';
    END IF;
    IF v_voucher.end_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       AND v_now > v_voucher.end_date::date THEN
      RAISE EXCEPTION 'Masa berlaku voucher sudah berakhir';
    END IF;

    v_voucher_limit := COALESCE(v_voucher.quota, v_voucher.max_uses, v_voucher.max_usage);
    IF v_voucher_limit IS NOT NULL
       AND COALESCE(v_voucher.used_count, 0) >= v_voucher_limit THEN
      RAISE EXCEPTION 'Kuota voucher sudah habis';
    END IF;
  END IF;

  -- Validate promotion identifiers before casting to bigint.
  IF EXISTS (
    SELECT 1
      FROM jsonb_array_elements(v_cart) AS entry(value)
     WHERE value->>'type' = 'bundle'
       AND COALESCE(value->>'bundleId', '') !~ '^[0-9]+$'
  ) THEN
    RAISE EXCEPTION 'ID paket bundling tidak valid';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM jsonb_array_elements(v_cart) AS entry(value)
     WHERE value->>'type' = 'tebus'
       AND COALESCE(value->>'tebusId', '') !~ '^[0-9]+$'
  ) THEN
    RAISE EXCEPTION 'ID promo tebus murah tidak valid';
  END IF;

  SELECT COALESCE(
           array_agg(DISTINCT (value->>'bundleId')::bigint ORDER BY (value->>'bundleId')::bigint),
           ARRAY[]::bigint[]
         )
    INTO v_bundle_ids
    FROM jsonb_array_elements(v_cart) AS entry(value)
   WHERE value->>'type' = 'bundle';

  SELECT COALESCE(
           array_agg(DISTINCT (value->>'tebusId')::bigint ORDER BY (value->>'tebusId')::bigint),
           ARRAY[]::bigint[]
         )
    INTO v_tebus_ids
    FROM jsonb_array_elements(v_cart) AS entry(value)
   WHERE value->>'type' = 'tebus';

  -- Lock promotions in a stable order to reduce deadlock risk.
  FOREACH v_id IN ARRAY v_bundle_ids LOOP
    SELECT *
      INTO v_bundle
      FROM public.bundles
     WHERE id = v_id
     FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Paket bundling tidak ditemukan';
    END IF;
    IF COALESCE(v_bundle.is_active, true) = false THEN
      RAISE EXCEPTION 'Paket bundling sudah tidak aktif';
    END IF;
    IF v_bundle.start_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       AND v_now < v_bundle.start_date::date THEN
      RAISE EXCEPTION 'Paket bundling belum mulai berlaku';
    END IF;
    IF v_bundle.end_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       AND v_now > v_bundle.end_date::date THEN
      RAISE EXCEPTION 'Masa berlaku paket bundling sudah berakhir';
    END IF;
    IF COALESCE(jsonb_typeof(v_bundle.items), 'null') <> 'array' THEN
      RAISE EXCEPTION 'Isi paket bundling belum valid';
    END IF;
    IF jsonb_array_length(COALESCE(v_bundle.items, '[]'::jsonb)) = 0
       OR COALESCE(v_bundle.bundle_price, 0) <= 0 THEN
      RAISE EXCEPTION 'Isi atau harga paket bundling belum valid';
    END IF;
  END LOOP;

  FOREACH v_id IN ARRAY v_tebus_ids LOOP
    SELECT *
      INTO v_tebus
      FROM public.tebus_murah
     WHERE id = v_id
     FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Promo tebus murah tidak ditemukan';
    END IF;
    IF COALESCE(v_tebus.is_active, true) = false THEN
      RAISE EXCEPTION 'Promo tebus murah sudah tidak aktif';
    END IF;
    IF v_tebus.start_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       AND v_now < v_tebus.start_date::date THEN
      RAISE EXCEPTION 'Promo tebus murah belum mulai berlaku';
    END IF;
    IF v_tebus.end_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       AND v_now > v_tebus.end_date::date THEN
      RAISE EXCEPTION 'Masa berlaku promo tebus murah sudah berakhir';
    END IF;
    IF COALESCE(v_tebus.tebus_price, 0) <= 0
       OR COALESCE(v_tebus.product_id, '') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'Pengaturan promo tebus murah belum valid';
    END IF;
  END LOOP;

  -- First pass: calculate total required stock for every product.
  FOR v_item IN
    SELECT value FROM jsonb_array_elements(v_cart)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Format item keranjang tidak valid';
    END IF;

    IF COALESCE(v_item->>'qty', '') !~ '^[1-9][0-9]{0,4}$' THEN
      RAISE EXCEPTION 'Jumlah produk tidak valid';
    END IF;
    v_qty := (v_item->>'qty')::integer;

    IF v_item->>'type' = 'product' THEN
      v_product_id := COALESCE(v_item->>'productId', v_item->>'product_id');
      IF COALESCE(v_product_id, '') !~ '^[0-9]+$' THEN
        RAISE EXCEPTION 'ID produk tidak valid';
      END IF;
      v_required_qty := COALESCE((v_required_stock->>v_product_id)::integer, 0) + v_qty;
      v_required_stock := jsonb_set(v_required_stock, ARRAY[v_product_id], to_jsonb(v_required_qty), true);

    ELSIF v_item->>'type' = 'tebus' THEN
      SELECT *
        INTO v_tebus
        FROM public.tebus_murah
       WHERE id = (v_item->>'tebusId')::bigint;

      v_product_id := v_tebus.product_id;
      v_required_qty := COALESCE((v_required_stock->>v_product_id)::integer, 0) + v_qty;
      v_required_stock := jsonb_set(v_required_stock, ARRAY[v_product_id], to_jsonb(v_required_qty), true);

      v_required_qty := COALESCE((v_tebus_qty_map->>(v_item->>'tebusId'))::integer, 0) + v_qty;
      v_tebus_qty_map := jsonb_set(v_tebus_qty_map, ARRAY[v_item->>'tebusId'], to_jsonb(v_required_qty), true);

    ELSIF v_item->>'type' = 'bundle' THEN
      SELECT *
        INTO v_bundle
        FROM public.bundles
       WHERE id = (v_item->>'bundleId')::bigint;

      FOR v_sub IN
        SELECT value FROM jsonb_array_elements(COALESCE(v_bundle.items, '[]'::jsonb))
      LOOP
        IF jsonb_typeof(v_sub) <> 'object'
           OR COALESCE(v_sub->>'product_id', '') !~ '^[0-9]+$'
           OR COALESCE(v_sub->>'qty', '') !~ '^[1-9][0-9]{0,4}$' THEN
          RAISE EXCEPTION 'Isi paket bundling tidak valid';
        END IF;

        v_product_id := v_sub->>'product_id';
        v_sub_qty := (v_sub->>'qty')::integer * v_qty;
        v_required_qty := COALESCE((v_required_stock->>v_product_id)::integer, 0) + v_sub_qty;
        v_required_stock := jsonb_set(v_required_stock, ARRAY[v_product_id], to_jsonb(v_required_qty), true);
      END LOOP;

    ELSE
      RAISE EXCEPTION 'Jenis item keranjang tidak dikenal';
    END IF;
  END LOOP;

  -- Lock product rows in a stable ID order and reject insufficient stock.
  FOR v_req IN
    SELECT key AS product_id, value::integer AS required_qty
      FROM jsonb_each_text(v_required_stock)
     ORDER BY key::bigint
  LOOP
    SELECT COALESCE(stock, 0)
      INTO v_stock
      FROM public.products
     WHERE id::text = v_req.product_id
     FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produk % tidak ditemukan', v_req.product_id;
    END IF;
    IF v_stock < v_req.required_qty THEN
      RAISE EXCEPTION 'Stok produk % tidak mencukupi. Tersedia %, dibutuhkan %',
        v_req.product_id, v_stock, v_req.required_qty;
    END IF;
  END LOOP;

  -- Second pass: calculate prices and create a trusted order-item snapshot.
  FOR v_item IN
    SELECT value FROM jsonb_array_elements(v_cart)
  LOOP
    v_qty := (v_item->>'qty')::integer;

    IF v_item->>'type' = 'product' THEN
      v_product_id := COALESCE(v_item->>'productId', v_item->>'product_id');
      SELECT *
        INTO v_product
        FROM public.products
       WHERE id::text = v_product_id;

      v_base_price := CASE
        WHEN COALESCE(v_product.promo_price, 0) > 0
         AND v_product.promo_price < v_product.price
          THEN v_product.promo_price
        ELSE v_product.price
      END;

      v_tier_price := NULL;
      SELECT split_part(tier_part, ':', 2)::numeric
        INTO v_tier_price
        FROM regexp_split_to_table(COALESCE(v_product.tier_prices, ''), ',') AS tier(tier_part)
       WHERE split_part(tier_part, ':', 1) ~ '^[0-9]+$'
         AND split_part(tier_part, ':', 2) ~ '^[0-9]+([.][0-9]+)?$'
         AND split_part(tier_part, ':', 2)::numeric > 0
         AND v_qty >= split_part(tier_part, ':', 1)::integer
       ORDER BY split_part(tier_part, ':', 1)::integer DESC
       LIMIT 1;

      v_unit_price := COALESCE(v_tier_price, v_base_price);
      v_variant := NULLIF(BTRIM(COALESCE(v_item->>'variant', '')), '');
      v_item_name := v_product.name || CASE WHEN v_variant IS NOT NULL THEN ' (' || v_variant || ')' ELSE '' END;
      v_line_total := v_unit_price * v_qty;

      v_subtotal := v_subtotal + v_line_total;
      v_eligible_subtotal := v_eligible_subtotal + v_line_total;
      v_total_hpp := v_total_hpp + COALESCE(v_product.hpp, 0) * v_qty;
      IF v_points_enabled THEN
        v_points_earned := v_points_earned + GREATEST(0, COALESCE(v_product.points, 0)) * v_qty;
      END IF;

      v_items_snapshot := v_items_snapshot || jsonb_build_array(jsonb_build_object(
        'key', COALESCE(v_item->>'key', ''),
        'type', 'product',
        'productId', v_product.id,
        'name', v_item_name,
        'variant', COALESCE(v_variant, ''),
        'price', v_unit_price,
        'qty', v_qty,
        'points', GREATEST(0, COALESCE(v_product.points, 0)),
        'hpp', GREATEST(0, COALESCE(v_product.hpp, 0))
      ));
      v_summary_parts := array_append(v_summary_parts, format('%s (%sx)', v_item_name, v_qty));

    ELSIF v_item->>'type' = 'tebus' THEN
      SELECT *
        INTO v_tebus
        FROM public.tebus_murah
       WHERE id = (v_item->>'tebusId')::bigint;

      SELECT *
        INTO v_product
        FROM public.products
       WHERE id::text = v_tebus.product_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Produk untuk promo tebus murah tidak tersedia';
      END IF;

      v_unit_price := v_tebus.tebus_price;
      v_item_name := '[Tebus Murah] ' || v_tebus.product_name;
      v_line_total := v_unit_price * v_qty;

      v_subtotal := v_subtotal + v_line_total;
      v_total_hpp := v_total_hpp + COALESCE(v_product.hpp, 0) * v_qty;
      IF v_points_enabled THEN
        v_points_earned := v_points_earned + GREATEST(0, COALESCE(v_product.points, 0)) * v_qty;
      END IF;

      v_items_snapshot := v_items_snapshot || jsonb_build_array(jsonb_build_object(
        'key', COALESCE(v_item->>'key', ''),
        'type', 'tebus',
        'tebusId', v_tebus.id,
        'productId', v_product.id,
        'name', v_item_name,
        'price', v_unit_price,
        'qty', v_qty,
        'points', GREATEST(0, COALESCE(v_product.points, 0)),
        'hpp', GREATEST(0, COALESCE(v_product.hpp, 0))
      ));
      v_summary_parts := array_append(v_summary_parts, format('%s (%sx)', v_item_name, v_qty));

    ELSIF v_item->>'type' = 'bundle' THEN
      SELECT *
        INTO v_bundle
        FROM public.bundles
       WHERE id = (v_item->>'bundleId')::bigint;

      v_bundle_price := COALESCE(v_bundle.bundle_price, 0);
      v_bundle_points := 0;
      v_bundle_hpp := 0;
      v_bundle_items_snapshot := '[]'::jsonb;

      FOR v_sub IN
        SELECT value FROM jsonb_array_elements(COALESCE(v_bundle.items, '[]'::jsonb))
      LOOP
        v_product_id := v_sub->>'product_id';
        v_sub_qty := (v_sub->>'qty')::integer;

        SELECT *
          INTO v_product
          FROM public.products
         WHERE id::text = v_product_id;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'Produk pada isi bundling tidak ditemukan';
        END IF;

        v_bundle_points := v_bundle_points + GREATEST(0, COALESCE(v_product.points, 0)) * v_sub_qty;
        v_bundle_hpp := v_bundle_hpp + GREATEST(0, COALESCE(v_product.hpp, 0)) * v_sub_qty;
        v_bundle_items_snapshot := v_bundle_items_snapshot || jsonb_build_array(jsonb_build_object(
          'product_id', v_product.id,
          'name', v_product.name,
          'price', v_product.price,
          'hpp', GREATEST(0, COALESCE(v_product.hpp, 0)),
          'points', GREATEST(0, COALESCE(v_product.points, 0)),
          'qty', v_sub_qty
        ));
      END LOOP;

      v_item_name := 'Paket: ' || COALESCE(v_bundle.name, 'Paket Bundling');
      v_line_total := v_bundle_price * v_qty;
      v_subtotal := v_subtotal + v_line_total;
      v_eligible_subtotal := v_eligible_subtotal + v_line_total;
      v_total_hpp := v_total_hpp + v_bundle_hpp * v_qty;
      IF v_points_enabled THEN
        v_points_earned := v_points_earned + v_bundle_points * v_qty;
      END IF;

      v_items_snapshot := v_items_snapshot || jsonb_build_array(jsonb_build_object(
        'key', COALESCE(v_item->>'key', ''),
        'type', 'bundle',
        'bundleId', v_bundle.id,
        'name', v_item_name,
        'price', v_bundle_price,
        'qty', v_qty,
        'points', v_bundle_points,
        'items', v_bundle_items_snapshot
      ));
      v_summary_parts := array_append(v_summary_parts, format('%s (%sx)', v_item_name, v_qty));
    END IF;
  END LOOP;

  -- Validate tebus-murah quantity against eligible non-tebus spend.
  FOR v_req IN
    SELECT key AS tebus_id, value::integer AS requested_qty
      FROM jsonb_each_text(v_tebus_qty_map)
     ORDER BY key::bigint
  LOOP
    SELECT *
      INTO v_tebus
      FROM public.tebus_murah
     WHERE id = v_req.tebus_id::bigint;

    v_required_qty := GREATEST(1, COALESCE(v_tebus.max_qty, 1));
    v_qty := CASE
      WHEN COALESCE(v_tebus.min_spend, 0) <= 0 THEN 1
      ELSE FLOOR(v_eligible_subtotal / v_tebus.min_spend)::integer
    END;

    IF COALESCE(v_tebus.allow_multiple, true) THEN
      v_qty := v_qty * v_required_qty;
    ELSIF v_qty > 0 THEN
      v_qty := v_required_qty;
    ELSE
      v_qty := 0;
    END IF;

    IF v_req.requested_qty > v_qty THEN
      RAISE EXCEPTION 'Belanja belum memenuhi syarat jumlah promo tebus murah';
    END IF;
  END LOOP;

  -- Calculate voucher discount from database values, not browser totals.
  IF v_voucher_code IS NOT NULL THEN
    IF v_eligible_subtotal < COALESCE(v_voucher.min_spend, 0) THEN
      RAISE EXCEPTION 'Minimal belanja untuk voucher belum terpenuhi';
    END IF;

    IF v_voucher.discount_type = 'percent' THEN
      v_discount_value := GREATEST(0, COALESCE(v_voucher.discount_value, 0));
      v_voucher_discount := ROUND(v_eligible_subtotal * v_discount_value / 100);
    ELSE
      v_discount_value := GREATEST(0, COALESCE(NULLIF(v_voucher.discount_value, 0), v_voucher.discount_amount, 0));
      v_voucher_discount := v_discount_value;
    END IF;

    v_voucher_discount := LEAST(v_voucher_discount, v_eligible_subtotal);
  END IF;

  -- Lock customer by normalized phone so simultaneous checkouts cannot overspend points.
  PERFORM pg_advisory_xact_lock(hashtext(v_phone));

  SELECT c.phone, GREATEST(0, COALESCE(c.points, 0))
    INTO v_customer_key, v_customer_points
    FROM public.customers c
   WHERE REGEXP_REPLACE(COALESCE(c.phone, ''), '\D', '', 'g') IN (v_phone, v_alt_phone)
   ORDER BY CASE
     WHEN REGEXP_REPLACE(COALESCE(c.phone, ''), '\D', '', 'g') = v_phone THEN 0
     ELSE 1
   END
   LIMIT 1
   FOR UPDATE;

  IF NOT FOUND THEN
    v_customer_points := 0;
  END IF;

  v_points_used := GREATEST(0, COALESCE((p_order->>'points_used')::integer, 0));

  -- Points are private customer value. A browser may redeem them only when
  -- the current Auth session owns the same phone and Supabase marks it verified.
  IF v_points_used > 0 THEN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'Verifikasi nomor WhatsApp dengan kode OTP sebelum menggunakan poin';
    END IF;

    SELECT REGEXP_REPLACE(COALESCE(u.phone, ''), '\D', '', 'g')
      INTO v_auth_phone
      FROM auth.users u
     WHERE u.id = (SELECT auth.uid())
       AND u.phone_confirmed_at IS NOT NULL;

    IF NOT FOUND OR COALESCE(v_auth_phone, '') = '' THEN
      RAISE EXCEPTION 'Nomor telepon belum diverifikasi melalui OTP';
    END IF;

    IF v_auth_phone LIKE '0%' THEN
      v_auth_phone := '62' || SUBSTRING(v_auth_phone FROM 2);
    ELSIF v_auth_phone LIKE '8%' THEN
      v_auth_phone := '62' || v_auth_phone;
    END IF;

    IF v_auth_phone <> v_phone THEN
      RAISE EXCEPTION 'Nomor yang terverifikasi tidak sama dengan nomor pada pesanan';
    END IF;
  END IF;

  IF v_points_used > 0 AND NOT v_points_enabled THEN
    RAISE EXCEPTION 'Penukaran poin sedang dinonaktifkan';
  END IF;
  IF v_points_used > v_customer_points THEN
    RAISE EXCEPTION 'Saldo poin tidak mencukupi';
  END IF;

  v_points_discount := ROUND(v_points_used * v_point_value_rupiah);
  IF v_points_discount > GREATEST(0, v_subtotal - v_voucher_discount) THEN
    RAISE EXCEPTION 'Jumlah poin melebihi nilai belanja yang dapat ditukar';
  END IF;

  v_total_discount := v_voucher_discount + v_points_discount;
  v_total_amount := GREATEST(0, ROUND(v_subtotal - v_total_discount));
  v_net_profit := v_total_amount - v_total_hpp;
  v_items_summary := array_to_string(v_summary_parts, ', ');

  -- Decrement each product once, after all validation and locks.
  FOR v_req IN
    SELECT key AS product_id, value::integer AS required_qty
      FROM jsonb_each_text(v_required_stock)
     ORDER BY key::bigint
  LOOP
    UPDATE public.products
       SET stock = COALESCE(stock, 0) - v_req.required_qty
     WHERE id::text = v_req.product_id
       AND COALESCE(stock, 0) >= v_req.required_qty;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Stok produk berubah. Muat ulang katalog lalu coba kembali.';
    END IF;
  END LOOP;

  IF v_voucher_code IS NOT NULL THEN
    UPDATE public.vouchers
       SET used_count = COALESCE(used_count, 0) + 1
     WHERE id = v_voucher.id;
  END IF;

  IF v_customer_key IS NULL THEN
    INSERT INTO public.customers (name, phone, address, points)
    VALUES (v_customer_name, v_phone, v_customer_address, 0)
    RETURNING phone INTO v_customer_key;
  END IF;

  UPDATE public.customers
     SET name = COALESCE(NULLIF(v_customer_name, ''), name),
         address = COALESCE(NULLIF(v_customer_address, ''), address),
         points = GREATEST(0, COALESCE(points, 0) - v_points_used)
   WHERE phone = v_customer_key;

  INSERT INTO public.orders (
    request_id, order_code,
    name, phone, address, items,
    iso_date, display_date, order_time,
    customer_name, customer_phone, customer_address,
    shipping, payment, shipping_method, payment_method,
    items_summary, items_json,
    subtotal, total_hpp, total_discount, final_total, net_profit,
    finance_snapshot_version,
    checkout_discount, discount_amount, voucher_discount, points_discount,
    voucher_code, points_used, points_earned, total_amount,
    payment_status, status, note
  ) VALUES (
    v_request_id, v_order_code,
    v_customer_name, v_phone, v_customer_address, v_items_snapshot,
    v_now::text, TO_CHAR(v_now, 'DD Mon YYYY'),
    TO_CHAR(now() AT TIME ZONE 'Asia/Jakarta', 'HH24:MI:SS'),
    v_customer_name, v_phone, v_customer_address,
    v_shipping_method, v_payment_method, v_shipping_method, v_payment_method,
    v_items_summary, v_items_snapshot,
    ROUND(v_subtotal), ROUND(v_total_hpp), ROUND(v_total_discount),
    ROUND(v_total_amount), ROUND(v_net_profit), 1,
    ROUND(v_total_discount), v_total_discount, ROUND(v_voucher_discount),
    ROUND(v_points_discount), v_voucher_code, v_points_used,
    v_points_earned, ROUND(v_total_amount),
    'Belum Lunas', 'Menunggu Konfirmasi', v_note
  )
  RETURNING id INTO v_order_id;

  RETURN jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'order_id', v_order_id,
    'order_code', v_order_code,
    'subtotal', ROUND(v_subtotal),
    'voucher_discount', ROUND(v_voucher_discount),
    'points_discount', ROUND(v_points_discount),
    'total_amount', ROUND(v_total_amount),
    'points_earned', v_points_earned
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_order_safe(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_order_safe(jsonb) TO anon, authenticated;

COMMIT;

-- Verification queries after applying:
-- 1. Verify the partial unique index exists on orders.request_id.
-- 2. Verify anon cannot insert/update/delete rows directly in orders.
-- 3. Verify anon can still call submit_order_safe(jsonb).
-- 4. Test one order with a regular product, one bundle, one tebus offer and a voucher.
-- 5. Test insufficient stock, inactive/expired voucher, exhausted voucher quota,
--    invalid tebus eligibility and insufficient points. Each must roll back completely.
-- 6. Submit the same request_id twice; the second response must return the first order.
-- 7. Confirm stock, voucher used_count and customer points change only once.
-- 8. Confirm order snapshot contains database-calculated prices/HPP and ignores
--    browser-supplied price, discount, points and bundle composition values.
