DROP FUNCTION IF EXISTS public.director_refer_many(uuid, uuid[]);

CREATE OR REPLACE FUNCTION public.director_refer_many(_book uuid, _units uuid[], _early boolean DEFAULT false)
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
  PERFORM set_config('app.skip_book_audit', '1', true);
  UPDATE public.erp_records SET payload = payload || jsonb_build_object('early_replies', CASE WHEN COALESCE(_early, false) THEN 'true' ELSE '' END) WHERE id = _book;
  PERFORM set_config('app.skip_book_audit', '0', true);
END $function$;

REVOKE EXECUTE ON FUNCTION public.director_refer_many(uuid, uuid[], boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.director_refer_many(uuid, uuid[], boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.director_refer(_book uuid, _unit uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ BEGIN PERFORM public.director_refer_many(_book, ARRAY[_unit], false); END $function$;

CREATE OR REPLACE FUNCTION public.unit_return(_book uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE b public.erp_records; u uuid; reply_id uuid;
BEGIN
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'unit' THEN RAISE EXCEPTION 'الكتاب ليس لدى القسم أو القطاع'; END IF;
  u := public._acting_unit(_book);
  IF u IS NULL THEN RAISE EXCEPTION 'الكتاب محال إلى جهة أخرى'; END IF;
  SELECT id INTO reply_id FROM public.erp_records WHERE kind = 'book' AND payload->>'parent_id' = _book::text AND payload->>'unit_id' = u::text;
  IF reply_id IS NULL THEN RAISE EXCEPTION 'أنشئ الكتاب الجديد وأرفقه بالكتاب الأصلي أولاً'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.book_signatures WHERE book_id = reply_id AND user_id = auth.uid() AND kind = 'signature') THEN RAISE EXCEPTION 'وقّع الكتاب الجديد قبل إرساله للمدير'; END IF;
  UPDATE public.book_movements SET left_at = now() WHERE book_id = _book AND left_at IS NULL AND station = 'unit' AND unit_id = u;
  IF public._refresh_holders(_book) = 0 THEN
    PERFORM public._move_book(_book, 'director_sign', 'المدير', NULL, 'بانتظار التوقيع');
  ELSIF b.payload->>'early_replies' = 'true' THEN
    UPDATE public.book_movements SET left_at = now() WHERE book_id = _book AND left_at IS NULL AND station = 'director_sign';
    INSERT INTO public.book_movements(book_id, department, actor_id, station) VALUES (_book, 'المدير', auth.uid(), 'director_sign');
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.director_hold(_book uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE b public.erp_records;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'هذا الإجراء من صلاحية المدير'; END IF;
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'unit' THEN RAISE EXCEPTION 'الكتاب ليس بانتظار بقية الجهات'; END IF;
  UPDATE public.book_movements SET left_at = now() WHERE book_id = _book AND left_at IS NULL AND station = 'director_sign';
END $function$;

REVOKE EXECUTE ON FUNCTION public.director_hold(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.director_hold(uuid) TO authenticated, service_role;