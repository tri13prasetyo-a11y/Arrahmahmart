-- DRAFT ONLY — final policy allow-list, apply after migrations 01–08.
-- This migration deliberately drops every existing policy on the application
-- tables below before recreating one explicit policy set. PostgreSQL combines
-- permissive policies with OR; leaving an old FOR ALL USING (true) policy in
-- place would silently defeat the new role matrix.

BEGIN;

DO $$
DECLARE
  v_policy record;
BEGIN
  FOR v_policy IN
    SELECT c.relname AS table_name, p.polname AS policy_name
      FROM pg_policy p
      JOIN pg_class c ON c.oid = p.polrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relname = ANY (ARRAY[
         'products','bundles','tebus_murah','vouchers','store_settings',
         'headlines','period_discounts','store_headlines','orders',
         'customers','product_requests','admin_users','admin_audit_logs',
         'vercel_quota_logs'
       ])
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', v_policy.policy_name, v_policy.table_name);
  END LOOP;
END;
$$;

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bundles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tebus_murah ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.headlines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.period_discounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_headlines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vercel_quota_logs ENABLE ROW LEVEL SECURITY;

-- Public storefront catalogue: safe columns only (column grants are in 01/08).
CREATE POLICY products_public_read ON public.products
  FOR SELECT TO anon USING (true);
CREATE POLICY products_customer_read ON public.products
  FOR SELECT TO authenticated USING (true);
CREATE POLICY products_staff_insert ON public.products
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('products.write')));
CREATE POLICY products_staff_update ON public.products
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('products.write')))
  WITH CHECK ((SELECT private.has_staff_permission('products.write')));
CREATE POLICY products_manager_delete ON public.products
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('products.delete')));

CREATE POLICY bundles_public_read ON public.bundles
  FOR SELECT TO anon USING (true);
CREATE POLICY bundles_customer_read ON public.bundles
  FOR SELECT TO authenticated USING (true);
CREATE POLICY bundles_staff_insert ON public.bundles
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('promotions.write')));
CREATE POLICY bundles_staff_update ON public.bundles
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('promotions.write')))
  WITH CHECK ((SELECT private.has_staff_permission('promotions.write')));
CREATE POLICY bundles_manager_delete ON public.bundles
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('promotions.delete')));

CREATE POLICY tebus_public_read ON public.tebus_murah
  FOR SELECT TO anon USING (true);
CREATE POLICY tebus_customer_read ON public.tebus_murah
  FOR SELECT TO authenticated USING (true);
CREATE POLICY tebus_staff_insert ON public.tebus_murah
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('promotions.write')));
CREATE POLICY tebus_staff_update ON public.tebus_murah
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('promotions.write')))
  WITH CHECK ((SELECT private.has_staff_permission('promotions.write')));
CREATE POLICY tebus_manager_delete ON public.tebus_murah
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('promotions.delete')));

CREATE POLICY vouchers_public_read ON public.vouchers
  FOR SELECT TO anon USING (true);
CREATE POLICY vouchers_customer_read ON public.vouchers
  FOR SELECT TO authenticated USING (true);
CREATE POLICY vouchers_staff_insert ON public.vouchers
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('promotions.write')));
CREATE POLICY vouchers_staff_update ON public.vouchers
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('promotions.write')))
  WITH CHECK ((SELECT private.has_staff_permission('promotions.write')));
CREATE POLICY vouchers_manager_delete ON public.vouchers
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('promotions.delete')));

CREATE POLICY store_settings_public_read ON public.store_settings
  FOR SELECT TO anon USING (true);
CREATE POLICY store_settings_customer_read ON public.store_settings
  FOR SELECT TO authenticated USING (true);
CREATE POLICY store_settings_owner_insert ON public.store_settings
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('settings.manage')));
CREATE POLICY store_settings_owner_update ON public.store_settings
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('settings.manage')))
  WITH CHECK ((SELECT private.has_staff_permission('settings.manage')));

-- Public content is readable by everyone; only manager/owner can change it.
CREATE POLICY headlines_public_read ON public.headlines
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY headlines_manager_insert ON public.headlines
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('content.manage')));
CREATE POLICY headlines_manager_update ON public.headlines
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('content.manage')))
  WITH CHECK ((SELECT private.has_staff_permission('content.manage')));
CREATE POLICY headlines_manager_delete ON public.headlines
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('content.manage')));

CREATE POLICY period_discounts_public_read ON public.period_discounts
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY period_discounts_manager_insert ON public.period_discounts
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('content.manage')));
CREATE POLICY period_discounts_manager_update ON public.period_discounts
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('content.manage')))
  WITH CHECK ((SELECT private.has_staff_permission('content.manage')));
CREATE POLICY period_discounts_manager_delete ON public.period_discounts
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('content.manage')));

CREATE POLICY store_headlines_public_read ON public.store_headlines
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY store_headlines_manager_insert ON public.store_headlines
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_staff_permission('content.manage')));
CREATE POLICY store_headlines_manager_update ON public.store_headlines
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('content.manage')))
  WITH CHECK ((SELECT private.has_staff_permission('content.manage')));
CREATE POLICY store_headlines_manager_delete ON public.store_headlines
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('content.manage')));

-- Operational manager/owner access only. No browser role can write orders.
CREATE POLICY orders_admin_read ON public.orders
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('orders.read')));

CREATE POLICY customers_admin_read ON public.customers
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('customers.read')));
CREATE POLICY customers_owner_update ON public.customers
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('customers.update')))
  WITH CHECK ((SELECT private.has_staff_permission('customers.update')));

-- Anyone may submit a product request, but only permitted staff may inspect or
-- change requests. The anonymous role has no SELECT/UPDATE/DELETE policy.
CREATE POLICY product_requests_public_insert ON public.product_requests
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY product_requests_staff_read ON public.product_requests
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('requests.manage')));
CREATE POLICY product_requests_staff_update ON public.product_requests
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_staff_permission('requests.manage')))
  WITH CHECK ((SELECT private.has_staff_permission('requests.manage')));
CREATE POLICY product_requests_staff_delete ON public.product_requests
  FOR DELETE TO authenticated
  USING ((SELECT private.has_staff_permission('requests.manage')));

-- Staff can read only their own membership record. Role changes use the
-- owner-only Edge Function and service-role server context.
CREATE POLICY admin_users_self_read ON public.admin_users
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY admin_audit_owner_read ON public.admin_audit_logs
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('audit.read')));
CREATE POLICY vercel_quota_owner_read ON public.vercel_quota_logs
  FOR SELECT TO authenticated
  USING ((SELECT private.has_staff_permission('quota.manage')));

COMMIT;

-- Required negative tests:
-- - no old FOR ALL USING (true) policies remain on these tables;
-- - anon can read only public catalogue/content and cannot read private tables;
-- - authenticated customers can read safe catalogue views but not customers/orders;
-- - staff cannot delete products/promotions, read customers/orders, or access finance;
-- - manager cannot adjust points, manage staff, edit settings or delete transactions;
-- - owner with AAL2 can perform only the operations in the permission matrix;
-- - forced REST calls receive the same denials as hidden UI controls.
