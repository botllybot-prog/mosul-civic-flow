CREATE OR REPLACE FUNCTION public.director_refer_many(_book uuid, _units uuid[])
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE b public.erp_records; matched int; wanted int;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'الإحالة للأقسام والقطاعات من صلاحية المدير'; END IF;
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'director' THEN RAISE EXCEPTION 'الكتاب ليس عند المدير'; END IF;
  SELECT count(DISTINCT x) INTO wanted FROM unnest(COALESCE(_units, '{}'::uuid[])) x;
  SELECT count(*) INTO matched FROM public.erp_records WHERE id = ANY(_units) AND kind IN ('sector', 'department');
  IF wanted = 0 OR matched <> wanted THEN RAISE EXCEPTION 'اختر قسماً أو قطاعاً واحداً على الأقل'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.book_signatures WHERE book_id = _book AND user_id = auth.uid() AND kind = 'signature') THEN RAISE EXCEPTION 'وقّع الكتاب قبل إحالته'; END IF;
  UPDATE public.book_movements SET left_at = now() WHERE book_id = _book AND left_at IS NULL;
  INSERT INTO public.book_movements(book_id, department, actor_id, unit_id, station)
    SELECT _book, name, auth.uid(), id, 'unit' FROM public.erp_records WHERE id = ANY(_units) AND kind IN ('sector', 'department') ORDER BY created_at, id;
  PERFORM public._refresh_holders(_book);
END $function$;

CREATE OR REPLACE FUNCTION public.unit_delegate_many(_book uuid, _sections uuid[])
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE b public.erp_records; u uuid := public.my_unit(); matched int; wanted int;
BEGIN
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'unit' THEN RAISE EXCEPTION 'الكتاب ليس لدى القسم أو القطاع'; END IF;
  IF NOT public.holds_book(_book, u) THEN RAISE EXCEPTION 'الكتاب محال إلى جهة أخرى'; END IF;
  SELECT count(DISTINCT x) INTO wanted FROM unnest(COALESCE(_sections, '{}'::uuid[])) x;
  SELECT count(*) INTO matched FROM public.erp_records WHERE id = ANY(_sections) AND kind = 'department' AND sector_id = u;
  IF wanted = 0 OR matched <> wanted THEN RAISE EXCEPTION 'اختر شعبة تابعة لكم'; END IF;
  IF EXISTS(SELECT 1 FROM public.erp_records WHERE kind = 'book' AND payload->>'parent_id' = _book::text AND payload->>'unit_id' = u::text) THEN RAISE EXCEPTION 'لا يمكن إحالة الكتاب بعد إنشاء الكتاب الجديد'; END IF;
  UPDATE public.book_movements SET left_at = now() WHERE book_id = _book AND left_at IS NULL AND station = 'unit' AND unit_id = u;
  INSERT INTO public.book_movements(book_id, department, actor_id, unit_id, station)
    SELECT _book, s.name, auth.uid(), s.id, 'unit' FROM public.erp_records s
    WHERE s.id = ANY(_sections) AND s.kind = 'department' AND s.sector_id = u AND NOT public.holds_book(_book, s.id) ORDER BY s.created_at, s.id;
  PERFORM public._refresh_holders(_book);
END $function$;