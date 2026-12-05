-- DRAFT ONLY — apply after migrations 01 through 07.
-- Hide product HPP and order finance snapshots from operational staff at the
-- SQL column-privilege layer. RLS alone cannot hide columns within a row.

BEGIN;

-- Existing production grants may include column-level privileges. REVOKE ALL
-- ON TABLE does not remove those column grants, so remove them explicitly
-- before restoring only the allow-listed access required by the storefront.
REVOKE SELECT (id,name,hpp,price,discount,stock,points_earned,tiers,img,variants,promo_price,img_fit,img_height,created_at,image_url,points,tier_prices),
       INSERT (id,name,hpp,price,discount,stock,points_earned,tiers,img,variants,promo_price,img_fit,img_height,created_at,image_url,points,tier_prices),
       UPDATE (id,name,hpp,price,discount,stock,points_earned,tiers,img,variants,promo_price,img_fit,img_height,created_at,image_url,points,tier_prices)
  ON TABLE public.products FROM PUBLIC, anon, authenticated;

REVOKE SELECT (id,name,p1,p2,p3,p4,p5,original_price,promo_price,img,start_date,end_date,created_at,theme,product_1_id,product_2_id,product_3_id,product_4_id,product_5_id,total_hpp,image_url,bundle_price,items,is_active,items_public),
       INSERT (id,name,p1,p2,p3,p4,p5,original_price,promo_price,img,start_date,end_date,created_at,theme,product_1_id,product_2_id,product_3_id,product_4_id,product_5_id,total_hpp,image_url,bundle_price,items,is_active,items_public),
       UPDATE (id,name,p1,p2,p3,p4,p5,original_price,promo_price,img,start_date,end_date,created_at,theme,product_1_id,product_2_id,product_3_id,product_4_id,product_5_id,total_hpp,image_url,bundle_price,items,is_active,items_public)
  ON TABLE public.bundles FROM PUBLIC, anon, authenticated;

REVOKE SELECT (id,iso_date,display_date,name,phone,address,items,subtotal,total_hpp,total_discount,points_used,final_total,net_profit,points_earned,shipping,payment,status,paid_date,checkout_discount,order_time,created_at,request_id,order_code,customer_name,customer_phone,customer_address,shipping_method,payment_method,items_summary,voucher_discount,points_discount,total_amount,payment_status,items_json,discount_amount,voucher_code,note,finance_snapshot_version),
       INSERT (id,iso_date,display_date,name,phone,address,items,subtotal,total_hpp,total_discount,points_used,final_total,net_profit,points_earned,shipping,payment,status,paid_date,checkout_discount,order_time,created_at,request_id,order_code,customer_name,customer_phone,customer_address,shipping_method,payment_method,items_summary,voucher_discount,points_discount,total_amount,payment_status,items_json,discount_amount,voucher_code,note,finance_snapshot_version),
       UPDATE (id,iso_date,display_date,name,phone,address,items,subtotal,total_hpp,total_discount,points_used,final_total,net_profit,points_earned,shipping,payment,status,paid_date,checkout_discount,order_time,created_at,request_id,order_code,customer_name,customer_phone,customer_address,shipping_method,payment_method,items_summary,voucher_discount,points_discount,total_amount,payment_status,items_json,discount_amount,voucher_code,note,finance_snapshot_version)
  ON TABLE public.orders FROM PUBLIC, anon, authenticated;

REVOKE SELECT (phone,name,address,points,total_spend,created_at),
       INSERT (phone,name,address,points,total_spend,created_at),
       UPDATE (phone,name,address,points,total_spend,created_at)
  ON TABLE public.customers FROM PUBLIC, anon, authenticated;

REVOKE SELECT (id,product_name,variant,grammage,needed_estimate,requester_name,requester_phone,status,created_at,customer_name,customer_phone,estimated_need,note),
       INSERT (id,product_name,variant,grammage,needed_estimate,requester_name,requester_phone,status,created_at,customer_name,customer_phone,estimated_need,note),
       UPDATE (id,product_name,variant,grammage,needed_estimate,requester_name,requester_phone,status,created_at,customer_name,customer_phone,estimated_need,note)
  ON TABLE public.product_requests FROM PUBLIC, anon, authenticated;

REVOKE SELECT (user_id,created_at,role,is_active,display_name,created_by,updated_at),
       INSERT (user_id,created_at,role,is_active,display_name,created_by,updated_at),
       UPDATE (user_id,created_at,role,is_active,display_name,created_by,updated_at)
  ON TABLE public.admin_users FROM PUBLIC, anon, authenticated;

REVOKE SELECT (id,quota_limit_gb,calibrated_used_gb,calibrated_at,cycle_reset_day,tracked_bytes,save_data_mode,updated_at),
       INSERT (id,quota_limit_gb,calibrated_used_gb,calibrated_at,cycle_reset_day,tracked_bytes,save_data_mode,updated_at),
       UPDATE (id,quota_limit_gb,calibrated_used_gb,calibrated_at,cycle_reset_day,tracked_bytes,save_data_mode,updated_at)
  ON TABLE public.vercel_quota_logs FROM PUBLIC, anon, authenticated;

REVOKE SELECT (id,store_name,wa_admin,bank_accounts,admin_pin,point_value,auto_point_on_confirm,auto_point,logo_url,created_at,tagline,point_min_spend,point_earn_amount,point_value_rupiah,points_enabled,delete_auth_code,store_address),
       INSERT (id,store_name,wa_admin,bank_accounts,admin_pin,point_value,auto_point_on_confirm,auto_point,logo_url,created_at,tagline,point_min_spend,point_earn_amount,point_value_rupiah,points_enabled,delete_auth_code,store_address),
       UPDATE (id,store_name,wa_admin,bank_accounts,admin_pin,point_value,auto_point_on_confirm,auto_point,logo_url,created_at,tagline,point_min_spend,point_earn_amount,point_value_rupiah,points_enabled,delete_auth_code,store_address)
  ON TABLE public.store_settings FROM PUBLIC, anon, authenticated;

REVOKE SELECT (id,name,normal_price,tebus_price,min_cart_amount,stock,img,start_date,end_date,created_at,product_id,product_name,min_spend,image_url,max_qty,allow_multiple,is_active),
       INSERT (id,name,normal_price,tebus_price,min_cart_amount,stock,img,start_date,end_date,created_at,product_id,product_name,min_spend,image_url,max_qty,allow_multiple,is_active),
       UPDATE (id,name,normal_price,tebus_price,min_cart_amount,stock,img,start_date,end_date,created_at,product_id,product_name,min_spend,image_url,max_qty,allow_multiple,is_active)
  ON TABLE public.tebus_murah FROM PUBLIC, anon, authenticated;

REVOKE SELECT (id,code,name,max_claim,claimed_count,start_date,end_date,min_spend,discount_amount,max_usage,used_count,created_at,max_uses,discount_type,discount_value,quota,is_active),
       INSERT (id,code,name,max_claim,claimed_count,start_date,end_date,min_spend,discount_amount,max_usage,used_count,created_at,max_uses,discount_type,discount_value,quota,is_active),
       UPDATE (id,code,name,max_claim,claimed_count,start_date,end_date,min_spend,discount_amount,max_usage,used_count,created_at,max_uses,discount_type,discount_value,quota,is_active)
  ON TABLE public.vouchers FROM PUBLIC, anon, authenticated;

-- Restore only the public storefront projections on base tables. Authenticated
-- staff receive their own allow-lists below; anonymous users get no private data.
GRANT SELECT (id,name,price,promo_price,stock,points,tier_prices,variants,image_url,img_fit,img_height,created_at)
  ON public.products TO anon;
GRANT SELECT (id,theme,product_1_id,product_2_id,product_3_id,product_4_id,product_5_id,original_price,promo_price,image_url,start_date,end_date,created_at,name,bundle_price,items_public,is_active)
  ON public.bundles TO anon;
GRANT SELECT (id,product_id,product_name,normal_price,tebus_price,min_spend,image_url,start_date,end_date,created_at,max_qty,allow_multiple,is_active)
  ON public.tebus_murah TO anon;
GRANT SELECT (id,code,name,discount_amount,min_spend,max_uses,used_count,created_at,discount_type,discount_value,quota,is_active)
  ON public.vouchers TO anon;
GRANT SELECT (id,store_name,tagline,logo_url,wa_admin,bank_accounts,point_value,created_at,point_value_rupiah,point_min_spend,point_earn_amount,points_enabled,store_address)
  ON public.store_settings TO anon;

-- ---------------------------------------------------------------------------
-- Products: operational users can manage selling data, but cannot read/write
-- the product HPP column. Owners use dedicated MFA-gated RPCs.
-- ---------------------------------------------------------------------------

REVOKE SELECT ON TABLE public.products FROM authenticated;
GRANT SELECT (
  id, name, price, promo_price, stock, points, variants, tier_prices,
  img_fit, img_height, image_url, created_at
) ON public.products TO authenticated;

REVOKE INSERT, UPDATE ON TABLE public.products FROM authenticated;
GRANT INSERT (
  name, price, promo_price, stock, points, variants, tier_prices, img_fit, image_url
) ON public.products TO authenticated;
GRANT UPDATE (
  name, price, promo_price, stock, points, variants, tier_prices, img_fit, image_url
) ON public.products TO authenticated;

-- ---------------------------------------------------------------------------
-- Bundles: expose the trigger-maintained public item projection only.
-- The private items JSON and total_hpp are not selectable by staff/manager.
-- Strip attempted HPP/cost fields before the public projection trigger runs.
-- ---------------------------------------------------------------------------

REVOKE SELECT ON TABLE public.bundles FROM authenticated;
GRANT SELECT (
  id, name, theme, product_1_id, product_2_id, product_3_id, product_4_id, product_5_id,
  original_price, promo_price, bundle_price, image_url, start_date, end_date,
  created_at, is_active, items_public
) ON public.bundles TO authenticated;

REVOKE INSERT, UPDATE ON TABLE public.bundles FROM authenticated;
GRANT INSERT (
  name, theme, product_1_id, product_2_id, product_3_id, product_4_id, product_5_id,
  original_price, promo_price, bundle_price, image_url, start_date, end_date,
  is_active, items
) ON public.bundles TO authenticated;
GRANT UPDATE (
  name, theme, product_1_id, product_2_id, product_3_id, product_4_id, product_5_id,
  original_price, promo_price, bundle_price, image_url, start_date, end_date,
  is_active, items
) ON public.bundles TO authenticated;

CREATE OR REPLACE FUNCTION private.strip_bundle_private_costs()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_items jsonb;
BEGIN
  SELECT COALESCE(
    jsonb_agg(item - 'hpp' - 'cost' - 'total_hpp' ORDER BY ord),
    '[]'::jsonb
  )
    INTO v_items
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(COALESCE(NEW.items,'[]'::jsonb))='array'
        THEN COALESCE(NEW.items,'[]'::jsonb) ELSE '[]'::jsonb END
    ) WITH ORDINALITY AS source(item,ord)
   WHERE jsonb_typeof(item)='object';

  NEW.items := COALESCE(v_items,'[]'::jsonb);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.strip_bundle_private_costs() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bundles_strip_private_costs ON public.bundles;
CREATE TRIGGER bundles_strip_private_costs
BEFORE INSERT OR UPDATE OF items ON public.bundles
FOR EACH ROW EXECUTE FUNCTION private.strip_bundle_private_costs();

-- Sanitize legacy bundle JSON as well as future writes. This trigger runs
-- before the public projection trigger so HPP/cost keys are removed at source.
UPDATE public.bundles
   SET items = COALESCE(items, '[]'::jsonb);

-- Store settings: phone-authenticated customers and staff receive only
-- storefront-safe settings columns. Delete codes, admin PINs and private
-- configuration columns are never selected by browser roles.
REVOKE SELECT ON TABLE public.store_settings FROM authenticated;
GRANT SELECT (
  id, store_name, tagline, wa_admin, store_address, logo_url, bank_accounts,
  points_enabled, point_value_rupiah, point_value, point_min_spend,
  point_earn_amount, created_at
) ON public.store_settings TO authenticated;

REVOKE INSERT, UPDATE ON TABLE public.store_settings FROM authenticated;
GRANT INSERT (
  store_name, tagline, wa_admin, store_address, logo_url, bank_accounts,
  points_enabled, point_value_rupiah
) ON public.store_settings TO authenticated;
GRANT UPDATE (
  store_name, tagline, wa_admin, store_address, logo_url, bank_accounts,
  points_enabled, point_value_rupiah
) ON public.store_settings TO authenticated;

-- ---------------------------------------------------------------------------
-- Orders: operational staff can read only order/customer/service fields.
-- HPP, net profit, finance snapshot version and raw item JSON are not directly
-- selectable. The owner receives the three finance fields via a gated RPC.
-- ---------------------------------------------------------------------------

REVOKE SELECT ON TABLE public.orders FROM authenticated;
GRANT SELECT (
  id, iso_date, display_date, name, phone, address, subtotal, total_discount,
  final_total, shipping, payment, status, paid_date, checkout_discount, order_time,
  created_at, request_id, order_code, customer_name, customer_phone,
  customer_address, shipping_method, payment_method, items_summary,
  voucher_discount, points_discount, points_earned, total_amount, payment_status,
  discount_amount, voucher_code, note
) ON public.orders TO authenticated;

CREATE OR REPLACE FUNCTION private.get_owner_finance_orders_impl()
RETURNS TABLE (
  order_id text,
  total_hpp bigint,
  finance_snapshot_version smallint,
  net_profit bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_staff_permission('finance.read') THEN
    RAISE EXCEPTION 'Akses laporan keuangan hanya untuk owner dengan MFA aktif';
  END IF;

  RETURN QUERY
  SELECT o.id, o.total_hpp, o.finance_snapshot_version, o.net_profit
    FROM public.orders o
   ORDER BY o.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION private.get_owner_product_costs_impl()
RETURNS TABLE (product_id bigint, hpp bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_staff_permission('finance.read') THEN
    RAISE EXCEPTION 'Akses HPP hanya untuk owner dengan MFA aktif';
  END IF;

  RETURN QUERY SELECT p.id, COALESCE(p.hpp,0) FROM public.products p ORDER BY p.id;
END;
$$;

CREATE OR REPLACE FUNCTION private.set_product_hpp_impl(p_product_id bigint, p_hpp bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_staff_permission('finance.read') THEN
    RAISE EXCEPTION 'Hanya owner dengan MFA aktif yang dapat mengubah HPP';
  END IF;
  IF p_hpp IS NULL OR p_hpp < 0 THEN
    RAISE EXCEPTION 'Nilai HPP tidak valid';
  END IF;

  UPDATE public.products SET hpp = p_hpp WHERE id = p_product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produk tidak ditemukan'; END IF;

  RETURN jsonb_build_object('ok',true,'product_id',p_product_id);
END;
$$;

-- Public RPCs are SECURITY INVOKER wrappers. Owner checks and sensitive
-- table access live in the non-exposed private schema.
CREATE OR REPLACE FUNCTION public.get_owner_finance_orders()
RETURNS TABLE (
  order_id text,
  total_hpp bigint,
  finance_snapshot_version smallint,
  net_profit bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT * FROM private.get_owner_finance_orders_impl();
$$;

CREATE OR REPLACE FUNCTION public.get_owner_product_costs()
RETURNS TABLE (product_id bigint, hpp bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT * FROM private.get_owner_product_costs_impl();
$$;

CREATE OR REPLACE FUNCTION public.set_product_hpp(p_product_id bigint, p_hpp bigint)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.set_product_hpp_impl(p_product_id, p_hpp);
$$;

REVOKE ALL ON FUNCTION private.get_owner_finance_orders_impl() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.get_owner_product_costs_impl() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.set_product_hpp_impl(bigint,bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.get_owner_finance_orders_impl() TO authenticated;
GRANT EXECUTE ON FUNCTION private.get_owner_product_costs_impl() TO authenticated;
GRANT EXECUTE ON FUNCTION private.set_product_hpp_impl(bigint,bigint) TO authenticated;
REVOKE ALL ON FUNCTION public.get_owner_finance_orders() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_owner_product_costs() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_product_hpp(bigint,bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_owner_finance_orders() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_owner_product_costs() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_product_hpp(bigint,bigint) TO authenticated;

COMMIT;

-- Verification:
-- 1. staff/manager SELECT products does not expose hpp.
-- 2. staff/manager SELECT bundles does not expose total_hpp or raw items.
-- 3. staff/manager SELECT orders does not expose total_hpp, net_profit,
--    finance_snapshot_version or items_json.
-- 4. only owner with AAL2 can call owner finance/cost RPCs.
-- 5. manager and staff cannot set HPP even by invoking the RPC directly.
-- 6. bundle items_public contains only allow-listed fields; injected hpp/cost
--    values are stripped from the underlying bundle item payload.
