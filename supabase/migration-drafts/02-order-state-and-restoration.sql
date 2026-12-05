-- DRAFT ONLY — DO NOT APPLY TO PRODUCTION YET.
-- Purpose: make cancellation/deletion idempotent, restore stock and voucher quota,
-- prevent reopening cancelled/completed orders, and prevent duplicate point grants.
--
-- Preconditions:
-- 1. Review the legacy order history and confirm how completed/cancelled orders were handled.
-- 2. Back up production before applying.
-- 3. Apply together with 01-public-views-and-rls.sql and the checkout-validation draft.
-- 4. Existing orders receive points_granted=false and assets_restored=false. This is
--    deliberate: historical point grants/stock restoration cannot be inferred safely.
--    Old cancelled orders must be audited manually before deletion.

BEGIN;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS points_granted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS assets_restored boolean NOT NULL DEFAULT false;

-- The UUID overloads conflict with the real orders.id type (text) and make
-- PostgREST RPC resolution ambiguous. The current application uses text IDs.
DROP FUNCTION IF EXISTS public.admin_update_order_status(uuid, text);
DROP FUNCTION IF EXISTS public.admin_toggle_order_payment_status(uuid);
DROP FUNCTION IF EXISTS public.cancel_order_transaction(uuid);
DROP FUNCTION IF EXISTS public.delete_order_with_restore(uuid, text);

-- One authoritative point-grant path: this trigger only.
CREATE OR REPLACE FUNCTION public.trg_auto_grant_points_on_complete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_clean text;
  v_alt text;
  v_customer_key text;
  v_points integer;
  v_enabled boolean;
BEGIN
  IF NEW.status = 'Selesai'
     AND COALESCE(OLD.status, '') <> 'Selesai'
     AND NOT COALESCE(NEW.points_granted, false) THEN

    SELECT COALESCE(points_enabled, true)
      INTO v_enabled
      FROM public.store_settings
      ORDER BY id
      LIMIT 1;

    IF COALESCE(v_enabled, true) THEN
      v_points := GREATEST(0, COALESCE(NEW.points_earned, 0));
      v_clean := REGEXP_REPLACE(COALESCE(NEW.customer_phone, ''), '\D', '', 'g');

      IF v_clean LIKE '0%' THEN
        v_clean := '62' || SUBSTRING(v_clean FROM 2);
      ELSIF v_clean LIKE '8%' THEN
        v_clean := '62' || v_clean;
      END IF;

      v_alt := CASE
        WHEN v_clean LIKE '62%' THEN '0' || SUBSTRING(v_clean FROM 3)
        ELSE v_clean
      END;

      IF v_points > 0 AND v_clean <> '' THEN
        SELECT phone
          INTO v_customer_key
          FROM public.customers
         WHERE REGEXP_REPLACE(COALESCE(phone, ''), '\D', '', 'g') IN (v_clean, v_alt)
         ORDER BY CASE
           WHEN REGEXP_REPLACE(COALESCE(phone, ''), '\D', '', 'g') = v_clean THEN 0
           ELSE 1
         END
         LIMIT 1
         FOR UPDATE;

        IF FOUND THEN
          UPDATE public.customers
             SET points = COALESCE(points, 0) + v_points,
                 name = COALESCE(NULLIF(NEW.customer_name, ''), name),
                 address = COALESCE(NULLIF(NEW.customer_address, ''), address)
           WHERE phone = v_customer_key;
        ELSE
          INSERT INTO public.customers (name, phone, address, points)
          VALUES (
            COALESCE(NULLIF(NEW.customer_name, ''), 'Pelanggan'),
            v_clean,
            COALESCE(NEW.customer_address, ''),
            v_points
          );
        END IF;

        -- The trigger is AFTER UPDATE OF status. Updating only points_granted
        -- does not invoke it recursively.
        UPDATE public.orders
           SET points_granted = true
         WHERE id = NEW.id;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Restore assets exactly once. This function is admin-only and uses text IDs.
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
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders
   WHERE id::text = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pesanan tidak ditemukan';
  END IF;

  IF v_order.status = 'Dibatalkan' THEN
    RETURN jsonb_build_object(
      'already_cancelled', true,
      'assets_restored', COALESCE(v_order.assets_restored, false)
    );
  END IF;

  IF COALESCE(v_order.assets_restored, false) THEN
    RAISE EXCEPTION 'Aset pesanan ini sudah pernah dipulihkan. Audit status transaksi sebelum mengulang pembatalan.';
  END IF;

  -- Existing completed orders have no reliable grant ledger yet. Do not guess
  -- whether historical points were granted; require a manual audit first.
  IF v_order.status = 'Selesai'
     AND COALESCE(v_order.points_earned, 0) > 0
     AND NOT COALESCE(v_order.points_granted, false) THEN
    RAISE EXCEPTION 'Pesanan selesai ini berasal dari versi lama. Audit riwayat poin sebelum membatalkan.';
  END IF;

  IF jsonb_typeof(v_order.items_json) = 'array' THEN
    IF jsonb_array_length(v_order.items_json) > 0 THEN
      v_items := v_order.items_json;
    ELSIF jsonb_typeof(v_order.items) = 'array' THEN
      v_items := v_order.items;
    ELSE
      v_items := '[]'::jsonb;
    END IF;
  ELSIF jsonb_typeof(v_order.items) = 'array' THEN
    v_items := v_order.items;
  ELSE
    v_items := '[]'::jsonb;
  END IF;

  IF jsonb_array_length(v_items) = 0 THEN
    RAISE EXCEPTION 'Detail item pesanan tidak tersedia; pemulihan stok dihentikan';
  END IF;

  FOR v_item IN
    SELECT value
      FROM jsonb_array_elements(v_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Format item pesanan tidak valid; pemulihan stok dihentikan';
    END IF;

    v_qty := CASE
      WHEN COALESCE(v_item->>'qty', '') ~ '^[1-9][0-9]{0,5}$'
        THEN (v_item->>'qty')::integer
      ELSE 1
    END;

    IF COALESCE(v_item->>'type', CASE WHEN v_item ? 'productId' OR v_item ? 'product_id' THEN 'product' ELSE '' END) IN ('product', 'tebus') THEN
      v_product_id := COALESCE(v_item->>'productId', v_item->>'product_id');
      IF COALESCE(v_product_id, '') = '' THEN
        RAISE EXCEPTION 'ID produk pada pesanan tidak ditemukan';
      END IF;

      UPDATE public.products
         SET stock = COALESCE(stock, 0) + v_qty
       WHERE id::text = v_product_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Produk % tidak ditemukan; pemulihan stok dihentikan', v_product_id;
      END IF;

    ELSIF v_item->>'type' = 'bundle' THEN
      IF jsonb_typeof(v_item->'items') <> 'array' THEN
        RAISE EXCEPTION 'Isi paket bundling tidak valid; pemulihan stok dihentikan';
      END IF;

      FOR v_sub IN
        SELECT value
          FROM jsonb_array_elements(COALESCE(v_item->'items', '[]'::jsonb))
      LOOP
        v_product_id := v_sub->>'product_id';
        IF COALESCE(v_product_id, '') = '' THEN
          RAISE EXCEPTION 'ID produk isi bundling tidak ditemukan';
        END IF;

        v_sub_qty := CASE
          WHEN COALESCE(v_sub->>'qty', '') ~ '^[1-9][0-9]{0,5}$'
            THEN (v_sub->>'qty')::integer
          ELSE 1
        END * v_qty;

        UPDATE public.products
           SET stock = COALESCE(stock, 0) + v_sub_qty
         WHERE id::text = v_product_id;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'Produk bundling % tidak ditemukan; pemulihan stok dihentikan', v_product_id;
        END IF;
      END LOOP;

    ELSE
      RAISE EXCEPTION 'Tipe item pesanan tidak dikenal: %', COALESCE(v_item->>'type', '(kosong)');
    END IF;
  END LOOP;

  IF NULLIF(BTRIM(COALESCE(v_order.voucher_code, '')), '') IS NOT NULL THEN
    UPDATE public.vouchers
       SET used_count = GREATEST(0, COALESCE(used_count, 0) - 1)
     WHERE UPPER(code) = UPPER(v_order.voucher_code);
  END IF;

  v_points_delta :=
    GREATEST(0, COALESCE(v_order.points_used, 0))
    - CASE
        WHEN COALESCE(v_order.points_granted, false)
          THEN GREATEST(0, COALESCE(v_order.points_earned, 0))
        ELSE 0
      END;

  v_normalized_phone := REGEXP_REPLACE(COALESCE(v_order.customer_phone, ''), '\D', '', 'g');
  IF v_normalized_phone LIKE '0%' THEN
    v_normalized_phone := '62' || SUBSTRING(v_normalized_phone FROM 2);
  ELSIF v_normalized_phone LIKE '8%' THEN
    v_normalized_phone := '62' || v_normalized_phone;
  END IF;
  v_alt := CASE
    WHEN v_normalized_phone LIKE '62%' THEN '0' || SUBSTRING(v_normalized_phone FROM 3)
    ELSE v_normalized_phone
  END;

  IF v_points_delta <> 0 AND NULLIF(v_normalized_phone, '') IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext(v_normalized_phone));

    SELECT phone
      INTO v_customer_key
      FROM public.customers
     WHERE REGEXP_REPLACE(COALESCE(phone, ''), '\D', '', 'g')
           IN (v_normalized_phone, v_alt)
     ORDER BY CASE
       WHEN REGEXP_REPLACE(COALESCE(phone, ''), '\D', '', 'g') = v_normalized_phone THEN 0
       ELSE 1
     END
     LIMIT 1
     FOR UPDATE;

    IF FOUND THEN
      UPDATE public.customers
         SET points = GREATEST(0, COALESCE(points, 0) + v_points_delta)
       WHERE phone = v_customer_key;
    ELSE
      IF v_points_delta < 0 THEN
        RAISE EXCEPTION 'Saldo pelanggan untuk pembalikan poin tidak ditemukan. Audit manual diperlukan.';
      END IF;
      INSERT INTO public.customers (name, phone, address, points)
      VALUES (
        COALESCE(NULLIF(v_order.customer_name, ''), 'Pelanggan'),
        v_normalized_phone,
        COALESCE(v_order.customer_address, ''),
        GREATEST(0, v_points_delta)
      );
    END IF;
  END IF;

  UPDATE public.orders
     SET status = 'Dibatalkan',
         assets_restored = true,
         points_granted = false
   WHERE id::text = p_order_id;

  RETURN jsonb_build_object('already_cancelled', false, 'assets_restored', true);
END;
$$;

-- Status changes are admin-only. Points are granted by the trigger above,
-- never manually in this RPC.
CREATE OR REPLACE FUNCTION public.admin_update_order_status(
  p_order_id text,
  p_status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;

  IF p_status NOT IN (
    'Menunggu Konfirmasi',
    'Diproses',
    'Dikirim',
    'Selesai',
    'Dibatalkan'
  ) THEN
    RAISE EXCEPTION 'Status pesanan tidak dikenal';
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders
   WHERE id::text = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pesanan tidak ditemukan';
  END IF;

  IF v_order.status = 'Dibatalkan' AND p_status <> 'Dibatalkan' THEN
    RAISE EXCEPTION 'Pesanan yang dibatalkan tidak dapat diaktifkan kembali';
  END IF;

  IF v_order.status = 'Selesai' AND p_status NOT IN ('Selesai', 'Dibatalkan') THEN
    RAISE EXCEPTION 'Pesanan selesai tidak dapat dikembalikan ke proses sebelumnya';
  END IF;

  IF p_status = 'Dibatalkan' THEN
    PERFORM public.cancel_order_transaction(p_order_id);
    RETURN;
  END IF;

  UPDATE public.orders
     SET status = p_status
   WHERE id::text = p_order_id;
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
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders
   WHERE id::text = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pesanan tidak ditemukan';
  END IF;

  IF v_order.status = 'Dibatalkan' THEN
    RAISE EXCEPTION 'Pesanan yang dibatalkan tidak dapat mengubah status pembayaran';
  END IF;

  v_next := CASE
    WHEN v_order.payment_status = 'Lunas' THEN 'Belum Lunas'
    ELSE 'Lunas'
  END;

  UPDATE public.orders
     SET payment_status = v_next
   WHERE id::text = p_order_id;

  RETURN jsonb_build_object('payment_status', v_next);
END;
$$;

-- Delete only after a verified restoration. Legacy cancelled orders that
-- pre-date assets_restored are intentionally blocked for manual stock audit.
CREATE OR REPLACE FUNCTION public.delete_order_with_restore(
  p_order_id text,
  p_auth_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_valid_code text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak. Hanya admin yang dapat menghapus transaksi.';
  END IF;

  SELECT COALESCE(NULLIF(BTRIM(delete_auth_code), ''), '123456')
    INTO v_valid_code
    FROM public.store_settings
   ORDER BY id
   LIMIT 1;

  IF BTRIM(COALESCE(p_auth_code, '')) <> COALESCE(v_valid_code, '123456') THEN
    RAISE EXCEPTION 'Kode otorisasi penghapusan salah';
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders
   WHERE id::text = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data pesanan tidak ditemukan';
  END IF;

  IF v_order.status <> 'Dibatalkan' THEN
    PERFORM public.cancel_order_transaction(p_order_id);
  ELSE
    SELECT *
      INTO v_order
      FROM public.orders
     WHERE id::text = p_order_id
     FOR UPDATE;

    IF NOT COALESCE(v_order.assets_restored, false) THEN
      RAISE EXCEPTION 'Pesanan lama sudah berstatus dibatalkan tetapi pemulihan aset belum tercatat. Audit stok dan voucher sebelum menghapus.';
    END IF;
  END IF;

  DELETE FROM public.orders WHERE id::text = p_order_id;
  RETURN jsonb_build_object('ok', true, 'deleted', true);
END;
$$;

-- Remove public execution from privileged admin transaction RPCs.
REVOKE ALL ON FUNCTION public.cancel_order_transaction(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_update_order_status(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_toggle_order_payment_status(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_order_with_restore(text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.cancel_order_transaction(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_order_status(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_toggle_order_payment_status(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_order_with_restore(text, text) TO authenticated;

COMMIT;

-- Verification after applying:
-- 1. Repeated cancellation must restore stock/voucher/points only once.
-- 2. Completed orders must grant points once, and cancellation must reverse only
--    grants recorded by points_granted=true.
-- 3. Old cancelled orders with assets_restored=false must not be deleted silently.
-- 4. Anonymous callers must receive permission denied for all admin RPCs.
-- 5. Non-admin authenticated users must receive 'Akses ditolak'.
