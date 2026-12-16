-- PROMOTED: do not apply this proposal copy separately.
-- The canonical implementation is BCM Core migration:
-- supabase/migrations/20261216100000_pos_cashier_payment_evidence_access.sql
-- Kept as historical source reference only.

-- PROPOSAL ONLY — review and apply in the BCM Management System repository.
-- Lets an authenticated sales operator upload/read evidence for their own POS sale.
-- It does not grant payment verification or journal permissions.

DROP POLICY IF EXISTS financial_evidence_pos_payment_upload ON storage.objects;
CREATE POLICY financial_evidence_pos_payment_upload
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'financial-evidence'
  AND (storage.foldername(name))[1] = public.current_user_org_id()::text
  AND (storage.foldername(name))[2] = 'sale-payment'
  AND public.has_permission('sales.operate')
  AND EXISTS (
    SELECT 1
    FROM public.sales s
    WHERE s.id::text = (storage.foldername(name))[3]
      AND s.organization_id = public.current_user_org_id()
      AND (s.cashier_user_id = auth.uid() OR public.is_owner())
  )
);

DROP POLICY IF EXISTS financial_evidence_pos_payment_read ON storage.objects;
CREATE POLICY financial_evidence_pos_payment_read
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'financial-evidence'
  AND (storage.foldername(name))[1] = public.current_user_org_id()::text
  AND (storage.foldername(name))[2] = 'sale-payment'
  AND public.has_permission('sales.operate')
  AND EXISTS (
    SELECT 1
    FROM public.sales s
    WHERE s.id::text = (storage.foldername(name))[3]
      AND s.organization_id = public.current_user_org_id()
      AND (s.cashier_user_id = auth.uid() OR public.is_owner())
  )
);

-- Intentionally no UPDATE/DELETE policy: financial evidence is append-only.
-- Existing owner-only financial_evidence_upload/read policies remain for other
-- evidence purposes. PostgreSQL permissive policies combine with OR.
