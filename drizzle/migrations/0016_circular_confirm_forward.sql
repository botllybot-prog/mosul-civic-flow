CREATE OR REPLACE FUNCTION public.registry_refer_many(_book uuid, _units uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    PERFORM set_config('app.skip_book_audit', '1', true);
    UPDATE public.erp_records SET payload = payload || jsonb_build_object('circular', 'true') WHERE id = _book;
    PERFORM set_config('app.skip_book_audit', '0', true);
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

-- A unit holding a registry circular confirms it without writing an answer.
CREATE OR REPLACE FUNCTION public.circular_confirm(_book uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.erp_records; u uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'يجب تسجيل الدخول'; END IF;
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'unit' OR b.payload->>'circular' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'التأكيد متاح للتعميم الموجود في بريدكم فقط';
  END IF;
  u := public._acting_unit(_book);
  IF u IS NULL THEN RAISE EXCEPTION 'الكتاب محال إلى جهة أخرى'; END IF;
  IF EXISTS(SELECT 1 FROM public.erp_records WHERE kind = 'book' AND payload->>'parent_id' = _book::text AND payload->>'unit_id' = u::text) THEN
    RAISE EXCEPTION 'لديكم جواب على هذا الكتاب؛ وقّعوه وأرسلوه للمدير';
  END IF;
  UPDATE public.book_movements SET left_at = now() WHERE book_id = _book AND left_at IS NULL AND station = 'unit' AND unit_id = u;
  IF public._refresh_holders(_book) = 0 THEN
    IF EXISTS(SELECT 1 FROM public.erp_records WHERE kind = 'book' AND payload->>'parent_id' = _book::text) THEN
      PERFORM public._move_book(_book, 'director_sign', 'المدير', NULL, 'بانتظار التوقيع');
    ELSE
      PERFORM public._move_book(_book, 'archived', 'الأرشيف', NULL, 'مكتمل');
      PERFORM set_config('app.skip_book_audit', '1', true);
      UPDATE public.erp_records SET payload = payload || jsonb_build_object('archived_at', now()::text) WHERE id = _book;
      PERFORM set_config('app.skip_book_audit', '0', true);
    END IF;
  END IF;
END $function$;

-- The holder of a circular (official book or memo) passes it on to other units and leaves it.
CREATE OR REPLACE FUNCTION public.circular_forward(_book uuid, _units uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.erp_records; u uuid; box text; wanted integer; matched integer; target_names text; prior_names text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'يجب تسجيل الدخول'; END IF;
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الكتاب غير موجود'; END IF;
  SELECT count(DISTINCT x) INTO wanted FROM unnest(COALESCE(_units, '{}'::uuid[])) x;
  SELECT count(*), string_agg(name, '، ' ORDER BY created_at, id) INTO matched, target_names
    FROM public.erp_records WHERE id = ANY(_units) AND kind IN ('sector', 'department');
  IF wanted = 0 OR matched <> wanted OR array_position(_units, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'اختر قسماً أو قطاعاً واحداً على الأقل';
  END IF;
  IF b.payload->>'stage' = 'memo' THEN
    box := public.my_box();
    IF NOT public._memo_holds(_book, box) THEN RAISE EXCEPTION 'هذا الكتاب ليس في بريدكم الوارد'; END IF;
    IF EXISTS(SELECT 1 FROM unnest(_units) x WHERE x::text = box) THEN RAISE EXCEPTION 'لا يمكن الإحالة إلى الجهة نفسها'; END IF;
    IF EXISTS(SELECT 1 FROM public.book_movements WHERE book_id = _book AND station = 'memo' AND unit_id = ANY(_units)) THEN
      RAISE EXCEPTION 'إحدى الجهات المحددة استلمت الكتاب سابقاً';
    END IF;
    INSERT INTO public.book_movements(book_id, department, actor_id, unit_id, station)
      SELECT _book, name, auth.uid(), id, 'memo' FROM public.erp_records WHERE id = ANY(_units) AND kind IN ('sector', 'department') ORDER BY created_at, id;
    prior_names := NULLIF(b.payload->>'to', '');
    PERFORM set_config('app.skip_book_audit', '1', true);
    UPDATE public.erp_records SET payload = payload || jsonb_build_object('to', concat_ws('، ', prior_names, target_names)) WHERE id = _book;
    PERFORM set_config('app.skip_book_audit', '0', true);
    PERFORM public._memo_leave(_book, box);
  ELSIF b.payload->>'stage' = 'unit' AND b.payload->>'circular' = 'true' THEN
    u := public._acting_unit(_book);
    IF u IS NULL THEN RAISE EXCEPTION 'الكتاب محال إلى جهة أخرى'; END IF;
    IF u = ANY(_units) THEN RAISE EXCEPTION 'لا يمكن الإحالة إلى الجهة نفسها'; END IF;
    IF EXISTS(SELECT 1 FROM public.book_movements WHERE book_id = _book AND left_at IS NULL AND station = 'unit' AND unit_id = ANY(_units)) THEN
      RAISE EXCEPTION 'إحدى الجهات المحددة لديها الكتاب حالياً';
    END IF;
    INSERT INTO public.book_movements(book_id, department, actor_id, unit_id, station)
      SELECT _book, name, auth.uid(), id, 'unit' FROM public.erp_records WHERE id = ANY(_units) AND kind IN ('sector', 'department') ORDER BY created_at, id;
    UPDATE public.book_movements SET left_at = now() WHERE book_id = _book AND left_at IS NULL AND station = 'unit' AND unit_id = u;
    PERFORM public._refresh_holders(_book);
  ELSE
    RAISE EXCEPTION 'إعادة الإحالة متاحة للتعميم الموجود في بريدكم فقط';
  END IF;
END $function$;

REVOKE EXECUTE ON FUNCTION public.circular_confirm(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.circular_forward(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.circular_confirm(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.circular_forward(uuid, uuid[]) TO authenticated, service_role;

-- Books the registry already circulated (never passed through the director) count as circulars.
SELECT set_config('app.skip_book_audit', '1', true);
UPDATE public.erp_records r SET payload = payload || jsonb_build_object('circular', 'true')
  WHERE r.kind = 'book' AND r.payload->>'stage' = 'unit'
    AND NOT EXISTS(SELECT 1 FROM public.book_movements m WHERE m.book_id = r.id AND m.station IN ('director', 'director_sign'));
SELECT set_config('app.skip_book_audit', '0', true);