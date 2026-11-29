CREATE OR REPLACE FUNCTION public.registry_refer_many(_book uuid, _units uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE b public.erp_records; wanted integer; matched integer; target_names text; prior_names text;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_registry() OR public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'الإحالة من الوارد من صلاحية الإدارية';
  END IF;
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR NOT (b.payload->>'stage' = 'registry_in' OR (b.payload->>'stage' = 'memo' AND public._memo_holds(_book, 'registry'))) THEN
    RAISE EXCEPTION 'هذا الكتاب ليس في بريد الإدارية الوارد';
  END IF;
  SELECT count(DISTINCT x) INTO wanted FROM unnest(COALESCE(_units, '{}'::uuid[])) x;
  SELECT count(*), string_agg(name, '، ' ORDER BY created_at, id) INTO matched, target_names
    FROM public.erp_records WHERE id = ANY(_units) AND kind IN ('sector', 'department');
  IF wanted = 0 OR matched <> wanted OR array_position(_units, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'اختر قسماً أو قطاعاً واحداً على الأقل';
  END IF;
  IF b.payload->>'stage' = 'registry_in' THEN
    UPDATE public.book_movements SET left_at = now() WHERE book_id = _book AND left_at IS NULL;
    INSERT INTO public.book_movements(book_id, department, actor_id, unit_id, station)
      SELECT _book, name, auth.uid(), id, 'unit' FROM public.erp_records WHERE id = ANY(_units) AND kind IN ('sector', 'department') ORDER BY created_at, id;
    PERFORM public._refresh_holders(_book);
  ELSE
    IF EXISTS(SELECT 1 FROM public.book_movements WHERE book_id = _book AND station = 'memo' AND unit_id = ANY(_units)) THEN
      RAISE EXCEPTION 'إحدى الجهات المحددة استلمت الكتاب سابقاً';
    END IF;
    INSERT INTO public.book_movements(book_id, department, actor_id, unit_id, station)
      SELECT _book, name, auth.uid(), id, 'memo' FROM public.erp_records WHERE id = ANY(_units) AND kind IN ('sector', 'department') ORDER BY created_at, id;
    prior_names := NULLIF(b.payload->>'to', '');
    PERFORM set_config('app.skip_book_audit', '1', true);
    UPDATE public.erp_records SET payload = payload || jsonb_build_object('to', concat_ws('، ', prior_names, target_names)) WHERE id = _book;
    PERFORM set_config('app.skip_book_audit', '0', true);
    PERFORM public._memo_leave(_book, 'registry');
  END IF;
END $function$;
REVOKE EXECUTE ON FUNCTION public.registry_refer_many(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registry_refer_many(uuid, uuid[]) TO authenticated, service_role;