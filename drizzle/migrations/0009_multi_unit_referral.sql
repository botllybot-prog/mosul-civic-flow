CREATE OR REPLACE FUNCTION public.holds_book(_book uuid, _unit uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _unit IS NOT NULL AND EXISTS(SELECT 1 FROM public.book_movements WHERE book_id = _book AND left_at IS NULL AND station = 'unit' AND unit_id = _unit) $function$;

CREATE OR REPLACE FUNCTION public._acting_unit(_book uuid)
 RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE u uuid := public.my_unit(); n int;
BEGIN
  IF public.holds_book(_book, u) THEN RETURN u; END IF;
  IF public.has_role(auth.uid(), 'admin') THEN
    SELECT count(DISTINCT unit_id) INTO n FROM public.book_movements WHERE book_id = _book AND left_at IS NULL AND station = 'unit' AND unit_id IS NOT NULL;
    IF n = 1 THEN RETURN (SELECT unit_id FROM public.book_movements WHERE book_id = _book AND left_at IS NULL AND station = 'unit' AND unit_id IS NOT NULL LIMIT 1); END IF;
  END IF;
  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public._refresh_holders(_book uuid)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE names text; first_unit uuid; n int;
BEGIN
  SELECT string_agg(department, '، ' ORDER BY entered_at, id), (array_agg(unit_id ORDER BY entered_at, id))[1], count(*) INTO names, first_unit, n
    FROM public.book_movements WHERE book_id = _book AND left_at IS NULL AND station = 'unit';
  IF n > 0 THEN
    PERFORM set_config('app.skip_book_audit', '1', true);
    UPDATE public.erp_records SET payload = payload || jsonb_build_object('department', names, 'stage', 'unit', 'status', 'قيد الإجراء', 'unit_id', first_unit::text) WHERE id = _book;
    PERFORM set_config('app.skip_book_audit', '0', true);
  END IF;
  RETURN n;
END $function$;

REVOKE EXECUTE ON FUNCTION public.holds_book(uuid, uuid) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._acting_unit(uuid) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._refresh_holders(uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.my_turn(_book uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT COALESCE((SELECT CASE COALESCE(b.payload->>'stage', '')
    WHEN 'registry_in' THEN public.has_role(auth.uid(), 'admin') OR public.is_registry()
    WHEN 'registry_out' THEN public.has_role(auth.uid(), 'admin') OR public.is_registry()
    WHEN 'director' THEN public.has_role(auth.uid(), 'admin')
    WHEN 'director_sign' THEN public.has_role(auth.uid(), 'admin')
    WHEN 'unit' THEN public.has_role(auth.uid(), 'admin') OR public.holds_book(b.id, public.my_unit())
    WHEN 'archived' THEN false
    ELSE EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = auth.uid())
         AND NOT EXISTS(SELECT 1 FROM public.unit_accounts WHERE user_id = auth.uid())
  END FROM public.erp_records b WHERE b.id = _book AND b.kind = 'book'), false) $function$;

CREATE OR REPLACE FUNCTION public.director_refer_many(_book uuid, _units uuid[])
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE b public.erp_records; found int; wanted int;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'الإحالة للأقسام والقطاعات من صلاحية المدير'; END IF;
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'director' THEN RAISE EXCEPTION 'الكتاب ليس عند المدير'; END IF;
  SELECT count(DISTINCT x) INTO wanted FROM unnest(COALESCE(_units, '{}'::uuid[])) x;
  SELECT count(*) INTO found FROM public.erp_records WHERE id = ANY(_units) AND kind IN ('sector', 'department');
  IF wanted = 0 OR found <> wanted THEN RAISE EXCEPTION 'اختر قسماً أو قطاعاً واحداً على الأقل'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.book_signatures WHERE book_id = _book AND user_id = auth.uid() AND kind = 'signature') THEN RAISE EXCEPTION 'وقّع الكتاب قبل إحالته'; END IF;
  UPDATE public.book_movements SET left_at = now() WHERE book_id = _book AND left_at IS NULL;
  INSERT INTO public.book_movements(book_id, department, actor_id, unit_id, station)
    SELECT _book, name, auth.uid(), id, 'unit' FROM public.erp_records WHERE id = ANY(_units) AND kind IN ('sector', 'department') ORDER BY created_at, id;
  PERFORM public._refresh_holders(_book);
END $function$;

CREATE OR REPLACE FUNCTION public.director_refer(_book uuid, _unit uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ BEGIN PERFORM public.director_refer_many(_book, ARRAY[_unit]); END $function$;

CREATE OR REPLACE FUNCTION public.unit_delegate_many(_book uuid, _sections uuid[])
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE b public.erp_records; u uuid := public.my_unit(); found int; wanted int;
BEGIN
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'unit' THEN RAISE EXCEPTION 'الكتاب ليس لدى القسم أو القطاع'; END IF;
  IF NOT public.holds_book(_book, u) THEN RAISE EXCEPTION 'الكتاب محال إلى جهة أخرى'; END IF;
  SELECT count(DISTINCT x) INTO wanted FROM unnest(COALESCE(_sections, '{}'::uuid[])) x;
  SELECT count(*) INTO found FROM public.erp_records WHERE id = ANY(_sections) AND kind = 'department' AND sector_id = u;
  IF wanted = 0 OR found <> wanted THEN RAISE EXCEPTION 'اختر شعبة تابعة لكم'; END IF;
  IF EXISTS(SELECT 1 FROM public.erp_records WHERE kind = 'book' AND payload->>'parent_id' = _book::text AND payload->>'unit_id' = u::text) THEN RAISE EXCEPTION 'لا يمكن إحالة الكتاب بعد إنشاء الكتاب الجديد'; END IF;
  UPDATE public.book_movements SET left_at = now() WHERE book_id = _book AND left_at IS NULL AND station = 'unit' AND unit_id = u;
  INSERT INTO public.book_movements(book_id, department, actor_id, unit_id, station)
    SELECT _book, s.name, auth.uid(), s.id, 'unit' FROM public.erp_records s
    WHERE s.id = ANY(_sections) AND s.kind = 'department' AND s.sector_id = u AND NOT public.holds_book(_book, s.id) ORDER BY s.created_at, s.id;
  PERFORM public._refresh_holders(_book);
END $function$;

CREATE OR REPLACE FUNCTION public.unit_delegate(_book uuid, _section uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ BEGIN PERFORM public.unit_delegate_many(_book, ARRAY[_section]); END $function$;

REVOKE EXECUTE ON FUNCTION public.director_refer_many(uuid, uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.director_refer_many(uuid, uuid[]) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.unit_delegate_many(uuid, uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.unit_delegate_many(uuid, uuid[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.save_reply(_book uuid, _subject text, _body text, _number text, _date text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE b public.erp_records; u uuid; unit_name text; reply_id uuid; num text; d text; data jsonb;
BEGIN
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'unit' THEN RAISE EXCEPTION 'الكتاب ليس لدى القسم أو القطاع'; END IF;
  u := public._acting_unit(_book);
  IF u IS NULL THEN RAISE EXCEPTION 'الكتاب محال إلى جهة أخرى'; END IF;
  IF COALESCE(trim(_subject), '') = '' THEN RAISE EXCEPTION 'أدخل موضوع الكتاب الجديد'; END IF;
  SELECT name INTO unit_name FROM public.erp_records WHERE id = u;
  SELECT id INTO reply_id FROM public.erp_records WHERE kind = 'book' AND payload->>'parent_id' = _book::text AND payload->>'unit_id' = u::text;
  IF reply_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.book_signatures WHERE book_id = reply_id AND kind = 'signature') THEN RAISE EXCEPTION 'لا يمكن تعديل الكتاب بعد توقيعه'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('municipal_book_serial'));
  num := COALESCE(NULLIF(trim(_number), ''), public.next_book_serial('reply_number', u));
  d := COALESCE(NULLIF(trim(_date), ''), to_char(now() AT TIME ZONE 'Asia/Baghdad', 'YYYY-MM-DD'));
  IF d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR length(num) > 30 THEN RAISE EXCEPTION 'رقم أو تاريخ غير صالح'; END IF;
  IF EXISTS(SELECT 1 FROM public.erp_records WHERE kind = 'book' AND id IS DISTINCT FROM reply_id AND payload->>'unit_id' = u::text AND payload->>'reply_number' = num) THEN RAISE EXCEPTION 'العدد % مستخدم لكتاب آخر', num; END IF;
  data := jsonb_build_object('parent_id', _book::text, 'unit_id', u::text, 'type', 'صادر', 'number', num, 'reply_number', num, 'reply_date', d, 'date', d,
    'body', COALESCE(_body, ''), 'source', unit_name, 'department', unit_name, 'status', 'قيد الإجراء', 'priority', COALESCE(b.payload->>'priority', 'عادي'), 'stage', 'reply');
  PERFORM set_config('app.skip_book_audit', '1', true);
  IF reply_id IS NULL THEN
    INSERT INTO public.erp_records(kind, name, payload) VALUES ('book', trim(_subject), data) RETURNING id INTO reply_id;
  ELSE
    UPDATE public.erp_records SET name = trim(_subject), payload = data WHERE id = reply_id;
  END IF;
  PERFORM set_config('app.skip_book_audit', '0', true);
  RETURN reply_id;
END $function$;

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
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.director_approve(_book uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE b public.erp_records;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'التوقيع النهائي من صلاحية المدير'; END IF;
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'director_sign' THEN RAISE EXCEPTION 'الكتاب ليس بانتظار توقيع المدير'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.erp_records WHERE kind = 'book' AND payload->>'parent_id' = _book::text)
     OR EXISTS(SELECT 1 FROM public.erp_records r WHERE r.kind = 'book' AND r.payload->>'parent_id' = _book::text
               AND NOT EXISTS(SELECT 1 FROM public.book_signatures s WHERE s.book_id = r.id AND s.user_id = auth.uid() AND s.kind = 'signature'))
  THEN RAISE EXCEPTION 'وقّع كل كتاب صادر مرفق قبل إحالته للإدارية'; END IF;
  PERFORM public._move_book(_book, 'registry_out', 'الإدارية • الصادر', NULL, 'قيد الإجراء');
END $function$;

CREATE OR REPLACE FUNCTION public.issue_outgoing(_book uuid, _out_number text, _out_date text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE b public.erp_records; reply_id uuid; num text; d text; first_reply boolean := true;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.is_registry()) THEN RAISE EXCEPTION 'إصدار الكتاب من صلاحية الإدارية'; END IF;
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'registry_out' THEN RAISE EXCEPTION 'الكتاب ليس في شعبة الصادر'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.erp_records WHERE kind = 'book' AND payload->>'parent_id' = _book::text) THEN RAISE EXCEPTION 'لا يوجد كتاب صادر مرفق'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('municipal_book_serial'));
  d := COALESCE(NULLIF(trim(_out_date), ''), to_char(now() AT TIME ZONE 'Asia/Baghdad', 'YYYY-MM-DD'));
  IF d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'رقم أو تاريخ غير صالح'; END IF;
  PERFORM public._move_book(_book, 'archived', 'الأرشيف', NULL, 'مكتمل');
  PERFORM set_config('app.skip_book_audit', '1', true);
  FOR reply_id IN SELECT id FROM public.erp_records WHERE kind = 'book' AND payload->>'parent_id' = _book::text ORDER BY created_at, id LOOP
    num := CASE WHEN first_reply THEN COALESCE(NULLIF(trim(_out_number), ''), public.next_book_serial('out_number')) ELSE public.next_book_serial('out_number') END;
    IF length(num) > 30 THEN RAISE EXCEPTION 'رقم أو تاريخ غير صالح'; END IF;
    IF EXISTS(SELECT 1 FROM public.erp_records WHERE kind = 'book' AND id <> reply_id AND payload->>'out_number' = num) THEN RAISE EXCEPTION 'رقم الصادر % مستخدم لكتاب آخر', num; END IF;
    UPDATE public.erp_records SET payload = payload || jsonb_build_object('out_number', num, 'out_date', d, 'number', num, 'date', d, 'stage', 'archived', 'archived_at', now()::text) WHERE id = reply_id;
    first_reply := false;
  END LOOP;
  UPDATE public.erp_records SET payload = payload || jsonb_build_object('archived_at', now()::text) WHERE id = _book;
  PERFORM set_config('app.skip_book_audit', '0', true);
END $function$;