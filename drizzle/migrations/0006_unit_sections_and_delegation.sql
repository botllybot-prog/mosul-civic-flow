CREATE FUNCTION public.my_top_unit() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.unit_id FROM public.unit_accounts a JOIN public.erp_records u ON u.id = a.unit_id
  WHERE a.user_id = auth.uid() AND a.kind = 'unit' AND (u.kind = 'sector' OR u.sector_id IS NULL) $$;
REVOKE EXECUTE ON FUNCTION public.my_top_unit() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_top_unit() TO authenticated, service_role;

ALTER POLICY unit_accounts_read ON public.unit_accounts USING (
  user_id = (SELECT auth.uid())
  OR (SELECT public.has_role((SELECT auth.uid()), 'admin'))
  OR unit_id IN (SELECT r.id FROM public.erp_records r WHERE r.kind = 'department' AND r.sector_id = (SELECT public.my_top_unit())));

CREATE FUNCTION public.unit_delegate(_book uuid, _section uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.erp_records; section_name text;
BEGIN
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'unit' THEN RAISE EXCEPTION 'الكتاب ليس لدى القسم أو القطاع'; END IF;
  IF public.my_unit()::text IS DISTINCT FROM b.payload->>'unit_id' THEN RAISE EXCEPTION 'الكتاب محال إلى جهة أخرى'; END IF;
  SELECT name INTO section_name FROM public.erp_records WHERE id = _section AND kind = 'department' AND sector_id::text = b.payload->>'unit_id';
  IF section_name IS NULL THEN RAISE EXCEPTION 'اختر شعبة تابعة لكم'; END IF;
  IF EXISTS(SELECT 1 FROM public.erp_records WHERE kind = 'book' AND payload->>'parent_id' = _book::text) THEN RAISE EXCEPTION 'لا يمكن إحالة الكتاب بعد إنشاء الكتاب الجديد'; END IF;
  PERFORM public._move_book(_book, 'unit', section_name, _section, 'قيد الإجراء');
END $$;
REVOKE EXECUTE ON FUNCTION public.unit_delegate(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unit_delegate(uuid, uuid) TO authenticated, service_role;