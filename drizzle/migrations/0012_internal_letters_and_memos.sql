CREATE OR REPLACE FUNCTION public.my_box() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN public.is_registry() THEN 'registry'
    WHEN public.my_unit() IS NOT NULL THEN public.my_unit()::text
    WHEN public.has_role(auth.uid(), 'admin') THEN 'director' END $$;

CREATE OR REPLACE FUNCTION public._memo_holds(_book uuid, _box text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _box IS NOT NULL AND EXISTS(SELECT 1 FROM public.book_movements m WHERE m.book_id = _book AND m.left_at IS NULL AND (
    (m.station = 'memo' AND m.unit_id::text = _box) OR (m.station = 'memo_director' AND _box = 'director') OR (m.station = 'memo_registry' AND _box = 'registry'))) $$;

CREATE OR REPLACE FUNCTION public._sees_book_direct(_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.has_role(auth.uid(), 'admin') OR public.is_registry()
    OR EXISTS(SELECT 1 FROM public.unit_accounts a JOIN public.book_movements m ON m.unit_id = a.unit_id
              WHERE a.user_id = auth.uid() AND m.book_id = _id)
    OR EXISTS(SELECT 1 FROM public.erp_records r WHERE r.id = _id AND r.kind = 'book' AND r.payload->>'from_box' = public.my_box())
    OR (NOT EXISTS(SELECT 1 FROM public.unit_accounts WHERE user_id = auth.uid())
        AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = auth.uid())) $$;

CREATE INDEX IF NOT EXISTS erp_records_linked_idx ON public.erp_records ((payload->>'linked_id')) WHERE kind = 'book';
CREATE INDEX IF NOT EXISTS erp_records_reply_to_idx ON public.erp_records ((payload->>'reply_to')) WHERE kind = 'book';

CREATE OR REPLACE FUNCTION public.can_see_book(_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public._sees_book_direct(public.book_root(_id))
    OR EXISTS(SELECT 1 FROM public.erp_records r WHERE r.kind = 'book'
              AND (r.payload->>'linked_id' = public.book_root(_id)::text OR r.payload->>'reply_to' = public.book_root(_id)::text)
              AND public._sees_book_direct(r.id)) $$;

CREATE OR REPLACE FUNCTION public.my_turn(_book uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE((SELECT CASE COALESCE(b.payload->>'stage', '')
    WHEN 'registry_in' THEN public.has_role(auth.uid(), 'admin') OR public.is_registry()
    WHEN 'registry_out' THEN public.has_role(auth.uid(), 'admin') OR public.is_registry()
    WHEN 'director' THEN public.has_role(auth.uid(), 'admin')
    WHEN 'director_sign' THEN public.has_role(auth.uid(), 'admin')
    WHEN 'unit' THEN public.has_role(auth.uid(), 'admin') OR public.holds_book(b.id, public.my_unit())
    WHEN 'archived' THEN false
    WHEN 'memo_draft' THEN COALESCE(b.payload->>'from_box' = public.my_box(), false)
    WHEN 'memo' THEN public._memo_holds(b.id, public.my_box())
    WHEN 'memo_done' THEN false
    ELSE EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = auth.uid())
         AND NOT EXISTS(SELECT 1 FROM public.unit_accounts WHERE user_id = auth.uid())
  END FROM public.erp_records b WHERE b.id = _book AND b.kind = 'book'), false) $$;

CREATE OR REPLACE FUNCTION public.mark_movement_seen(_movement uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  UPDATE public.book_movements m SET seen_at = now() WHERE m.id = _movement AND m.seen_at IS NULL AND (
    (m.station IN ('registry_in', 'registry_out') AND (public.is_registry() OR public.has_role(auth.uid(), 'admin')))
    OR (m.station IN ('director', 'director_sign') AND public.has_role(auth.uid(), 'admin'))
    OR (m.station = 'unit' AND m.unit_id = public.my_unit())
    OR (m.station = 'memo' AND m.unit_id = public.my_unit())
    OR (m.station = 'memo_director' AND public.my_box() = 'director')
    OR (m.station = 'memo_registry' AND public.my_box() = 'registry'));
END $$;

CREATE OR REPLACE FUNCTION public._memo_number(_box text, _skip uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE y text := to_char(now() AT TIME ZONE 'Asia/Baghdad', 'YYYY'); n int;
BEGIN
  SELECT COALESCE(MAX(split_part(payload->>'reply_number', '/', 2)::int), 0) + 1 INTO n FROM public.erp_records
    WHERE kind = 'book' AND id IS DISTINCT FROM _skip AND payload->>'reply_number' ~ ('^' || y || '/[0-9]{1,9}$')
      AND (payload->>'unit_id' = _box OR payload->>'from_box' = _box);
  RETURN y || '/' || n;
END $$;

CREATE OR REPLACE FUNCTION public.memo_next_number() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN public.my_box() IS NULL THEN '' ELSE public._memo_number(public.my_box(), NULL) END $$;

CREATE OR REPLACE FUNCTION public.memo_save(_id uuid, _kind text, _subject text, _body text, _number text, _date text, _reply_to uuid, _linked uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE box text := public.my_box(); box_name text; num text; d text; data jsonb; cur public.erp_records; new_id uuid := _id;
BEGIN
  IF box IS NULL THEN RAISE EXCEPTION 'لا يملك هذا الحساب صفحة بريد'; END IF;
  IF _kind IS NULL OR _kind NOT IN ('كتاب', 'مذكرة') THEN RAISE EXCEPTION 'نوع الكتاب غير صالح'; END IF;
  IF COALESCE(trim(_subject), '') = '' OR length(trim(_subject)) > 200 THEN RAISE EXCEPTION 'أدخل موضوع الكتاب'; END IF;
  IF length(COALESCE(_body, '')) > 4000 THEN RAISE EXCEPTION 'نص الكتاب طويل جداً'; END IF;
  IF _id IS NOT NULL THEN
    SELECT * INTO cur FROM public.erp_records WHERE id = _id AND kind = 'book' FOR UPDATE;
    IF NOT FOUND OR cur.payload->>'stage' IS DISTINCT FROM 'memo_draft' OR cur.payload->>'from_box' IS DISTINCT FROM box THEN RAISE EXCEPTION 'لا يمكن تعديل هذا الكتاب'; END IF;
    IF EXISTS(SELECT 1 FROM public.book_signatures WHERE book_id = _id AND kind = 'signature') THEN RAISE EXCEPTION 'لا يمكن تعديل الكتاب بعد توقيعه'; END IF;
  END IF;
  IF _reply_to IS NOT NULL AND (_reply_to IS NOT DISTINCT FROM _id OR NOT public.can_see_book(_reply_to)
      OR NOT EXISTS(SELECT 1 FROM public.erp_records WHERE id = _reply_to AND kind = 'book')) THEN RAISE EXCEPTION 'الكتاب المجاب عليه غير متاح'; END IF;
  IF _linked IS NOT NULL AND (_linked IS NOT DISTINCT FROM _id OR NOT public.can_see_book(_linked)
      OR NOT EXISTS(SELECT 1 FROM public.erp_records WHERE id = _linked AND kind = 'book')) THEN RAISE EXCEPTION 'الكتاب المرفق غير متاح'; END IF;
  box_name := CASE box WHEN 'director' THEN 'مكتب المدير' WHEN 'registry' THEN 'الشؤون الإدارية'
    ELSE (SELECT name FROM public.erp_records WHERE id = box::uuid) END;
  PERFORM pg_advisory_xact_lock(hashtext('municipal_book_serial'));
  num := COALESCE(NULLIF(trim(_number), ''), public._memo_number(box, _id));
  d := COALESCE(NULLIF(trim(_date), ''), to_char(now() AT TIME ZONE 'Asia/Baghdad', 'YYYY-MM-DD'));
  IF d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR length(num) > 30 THEN RAISE EXCEPTION 'رقم أو تاريخ غير صالح'; END IF;
  IF EXISTS(SELECT 1 FROM public.erp_records WHERE kind = 'book' AND id IS DISTINCT FROM _id AND payload->>'reply_number' = num
      AND (payload->>'unit_id' = box OR payload->>'from_box' = box)) THEN RAISE EXCEPTION 'العدد % مستخدم لكتاب آخر', num; END IF;
  data := jsonb_build_object('type', _kind, 'stage', 'memo_draft', 'from_box', box, 'source', box_name, 'number', num, 'reply_number', num,
    'reply_date', d, 'date', d, 'body', COALESCE(_body, ''), 'department', box_name, 'status', 'مسودة', 'priority', 'عادي',
    'reply_to', COALESCE(_reply_to::text, ''), 'linked_id', COALESCE(_linked::text, ''))
    || CASE WHEN box NOT IN ('director', 'registry') THEN jsonb_build_object('unit_id', box) ELSE '{}'::jsonb END;
  PERFORM set_config('app.skip_book_audit', '1', true);
  IF _id IS NULL THEN
    INSERT INTO public.erp_records(kind, name, payload) VALUES ('book', trim(_subject), data) RETURNING id INTO new_id;
  ELSE
    UPDATE public.erp_records SET name = trim(_subject), payload = data WHERE id = _id;
  END IF;
  PERFORM set_config('app.skip_book_audit', '0', true);
  RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION public._memo_leave(_book uuid, _box text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE remaining text;
BEGIN
  UPDATE public.book_movements m SET left_at = now() WHERE m.book_id = _book AND m.left_at IS NULL AND (
    (m.station = 'memo' AND m.unit_id::text = _box) OR (m.station = 'memo_director' AND _box = 'director') OR (m.station = 'memo_registry' AND _box = 'registry'));
  SELECT string_agg(department, '، ' ORDER BY entered_at, id) INTO remaining FROM public.book_movements WHERE book_id = _book AND left_at IS NULL;
  PERFORM set_config('app.skip_book_audit', '1', true);
  IF remaining IS NULL THEN
    UPDATE public.erp_records SET payload = payload || jsonb_build_object('stage', 'memo_done', 'status', 'مكتمل', 'department', COALESCE(payload->>'to', ''))
      WHERE id = _book AND payload->>'stage' = 'memo';
  ELSE
    UPDATE public.erp_records SET payload = payload || jsonb_build_object('department', remaining) WHERE id = _book AND payload->>'stage' = 'memo';
  END IF;
  PERFORM set_config('app.skip_book_audit', '0', true);
END $$;

CREATE OR REPLACE FUNCTION public.memo_send(_id uuid, _targets text[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE box text := public.my_box(); b public.erp_records; t text; nm text; names text[] := '{}'; orig uuid;
BEGIN
  SELECT * INTO b FROM public.erp_records WHERE id = _id AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR box IS NULL OR b.payload->>'stage' IS DISTINCT FROM 'memo_draft' OR b.payload->>'from_box' IS DISTINCT FROM box THEN RAISE EXCEPTION 'هذا الكتاب ليس مسودة لدى صفحتكم'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.book_signatures WHERE book_id = _id AND user_id = auth.uid() AND kind = 'signature') THEN RAISE EXCEPTION 'وقّع الكتاب قبل إرساله'; END IF;
  IF _targets IS NULL OR cardinality(_targets) = 0 THEN RAISE EXCEPTION 'حدّد جهة واحدة على الأقل'; END IF;
  FOR t IN SELECT DISTINCT x FROM unnest(_targets) x LOOP
    IF t IS NULL OR t = box THEN RAISE EXCEPTION 'لا يمكن توجيه الكتاب إلى الجهة المرسلة نفسها'; END IF;
    IF t = 'director' THEN
      INSERT INTO public.book_movements(book_id, department, actor_id, station) VALUES (_id, 'المدير', auth.uid(), 'memo_director');
      names := names || 'المدير'::text;
    ELSIF t = 'registry' THEN
      INSERT INTO public.book_movements(book_id, department, actor_id, station) VALUES (_id, 'الشؤون الإدارية', auth.uid(), 'memo_registry');
      names := names || 'الشؤون الإدارية'::text;
    ELSIF t ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
      SELECT name INTO nm FROM public.erp_records WHERE id = t::uuid AND kind IN ('sector', 'department');
      IF nm IS NULL THEN RAISE EXCEPTION 'إحدى الجهات المحددة غير موجودة'; END IF;
      INSERT INTO public.book_movements(book_id, department, actor_id, unit_id, station) VALUES (_id, nm, auth.uid(), t::uuid, 'memo');
      names := names || nm;
    ELSE RAISE EXCEPTION 'إحدى الجهات المحددة غير موجودة';
    END IF;
  END LOOP;
  PERFORM set_config('app.skip_book_audit', '1', true);
  UPDATE public.erp_records SET payload = payload || jsonb_build_object('stage', 'memo', 'status', 'قيد الإجراء',
    'to', array_to_string(names, '، '), 'department', array_to_string(names, '، '), 'sent_at', now()::text) WHERE id = _id;
  PERFORM set_config('app.skip_book_audit', '0', true);
  -- Answering a received letter closes the sender's copy of it.
  IF b.payload->>'reply_to' ~ '^[0-9a-fA-F-]{36}$' THEN
    orig := (b.payload->>'reply_to')::uuid;
    IF public._memo_holds(orig, box) THEN PERFORM public._memo_leave(orig, box); END IF;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.memo_close(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE box text := public.my_box();
BEGIN
  PERFORM 1 FROM public.erp_records WHERE id = _id AND kind = 'book' FOR UPDATE;
  IF NOT public._memo_holds(_id, box) THEN RAISE EXCEPTION 'هذا الكتاب ليس في بريدكم الوارد'; END IF;
  PERFORM public._memo_leave(_id, box);
END $$;

REVOKE EXECUTE ON FUNCTION public.my_box(), public._memo_holds(uuid, text), public._sees_book_direct(uuid), public._memo_number(text, uuid), public._memo_leave(uuid, text),
  public.memo_next_number(), public.memo_save(uuid, text, text, text, text, text, uuid, uuid), public.memo_send(uuid, text[]), public.memo_close(uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public._memo_number(text, uuid), public._memo_leave(uuid, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.my_box(), public._memo_holds(uuid, text), public._sees_book_direct(uuid),
  public.memo_next_number(), public.memo_save(uuid, text, text, text, text, text, uuid, uuid), public.memo_send(uuid, text[]), public.memo_close(uuid) TO authenticated, service_role;