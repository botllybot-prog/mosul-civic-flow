ALTER TABLE public.book_movements ADD COLUMN unit_id uuid, ADD COLUMN station text, ADD COLUMN seen_at timestamptz;
CREATE INDEX IF NOT EXISTS book_movements_unit_id_idx ON public.book_movements(unit_id);
CREATE INDEX IF NOT EXISTS book_movements_book_id_idx ON public.book_movements(book_id);
ALTER TABLE public.book_signatures ADD COLUMN kind text NOT NULL DEFAULT 'signature';
ALTER TABLE public.book_signatures ADD CONSTRAINT book_signatures_kind_check CHECK (kind IN ('signature','margin','stamp'));
CREATE INDEX IF NOT EXISTS book_signatures_book_id_idx ON public.book_signatures(book_id);

CREATE TABLE public.unit_accounts(
  user_id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('registry','unit')),
  unit_id uuid REFERENCES public.erp_records(id) ON DELETE CASCADE,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unit_accounts_unit_check CHECK ((kind = 'unit') = (unit_id IS NOT NULL))
);
CREATE INDEX unit_accounts_unit_id_idx ON public.unit_accounts(unit_id);
GRANT SELECT ON public.unit_accounts TO authenticated;
GRANT ALL ON public.unit_accounts TO service_role;
ALTER TABLE public.unit_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY unit_accounts_read ON public.unit_accounts FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE FUNCTION public.is_registry() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(SELECT 1 FROM public.unit_accounts WHERE user_id = auth.uid() AND kind = 'registry') $$;
CREATE FUNCTION public.my_unit() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT unit_id FROM public.unit_accounts WHERE user_id = auth.uid() AND kind = 'unit' $$;
CREATE FUNCTION public.book_root(_id uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN payload->>'parent_id' ~ '^[0-9a-fA-F-]{36}$' THEN (payload->>'parent_id')::uuid ELSE id END
  FROM public.erp_records WHERE id = _id $$;
CREATE FUNCTION public.can_see_book(_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'admin') OR public.is_registry()
    OR EXISTS(SELECT 1 FROM public.unit_accounts a JOIN public.book_movements m ON m.unit_id = a.unit_id
              WHERE a.user_id = auth.uid() AND m.book_id = public.book_root(_id))
    OR (NOT EXISTS(SELECT 1 FROM public.unit_accounts WHERE user_id = auth.uid())
        AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = auth.uid())) $$;
CREATE FUNCTION public.my_turn(_book uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT CASE COALESCE(b.payload->>'stage', '')
    WHEN 'registry_in' THEN public.has_role(auth.uid(), 'admin') OR public.is_registry()
    WHEN 'registry_out' THEN public.has_role(auth.uid(), 'admin') OR public.is_registry()
    WHEN 'director' THEN public.has_role(auth.uid(), 'admin')
    WHEN 'director_sign' THEN public.has_role(auth.uid(), 'admin')
    WHEN 'unit' THEN public.has_role(auth.uid(), 'admin') OR public.my_unit()::text = b.payload->>'unit_id'
    WHEN 'archived' THEN false
    ELSE EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = auth.uid())
         AND NOT EXISTS(SELECT 1 FROM public.unit_accounts WHERE user_id = auth.uid())
  END FROM public.erp_records b WHERE b.id = _book AND b.kind = 'book'), false) $$;
CREATE FUNCTION public.attachment_book(_name text) RETURNS uuid LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN split_part(_name, '/', 1) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    THEN split_part(_name, '/', 1)::uuid END $$;
REVOKE EXECUTE ON FUNCTION public.is_registry(), public.my_unit(), public.book_root(uuid), public.can_see_book(uuid), public.my_turn(uuid), public.attachment_book(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_registry(), public.my_unit(), public.book_root(uuid), public.can_see_book(uuid), public.my_turn(uuid), public.attachment_book(text) TO authenticated, service_role;

ALTER POLICY municipal_read ON public.erp_records USING (
  CASE WHEN kind = 'book' THEN public.can_see_book(id)
       ELSE EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = (SELECT auth.uid())) END);
ALTER POLICY movements_read ON public.book_movements USING (public.can_see_book(book_id));
ALTER POLICY signature_read ON public.book_signatures USING (public.can_see_book(book_id));
ALTER POLICY signature_own ON public.book_signatures WITH CHECK (user_id = (SELECT auth.uid()) AND public.my_turn(public.book_root(book_id)));

CREATE TABLE public.book_attachments(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES public.erp_records(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  file_name text NOT NULL,
  path text NOT NULL UNIQUE,
  size_bytes bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX book_attachments_book_id_idx ON public.book_attachments(book_id);
GRANT SELECT, INSERT ON public.book_attachments TO authenticated;
GRANT ALL ON public.book_attachments TO service_role;
ALTER TABLE public.book_attachments ENABLE ROW LEVEL SECURITY;
CREATE POLICY attachments_read ON public.book_attachments FOR SELECT TO authenticated USING (public.can_see_book(book_id));
CREATE POLICY attachments_add ON public.book_attachments FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND public.my_turn(public.book_root(book_id)) AND public.attachment_book(path) = public.book_root(book_id));
CREATE POLICY book_files_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'book-attachments' AND public.can_see_book(public.attachment_book(name)));
CREATE POLICY book_files_add ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'book-attachments' AND public.my_turn(public.attachment_book(name)));

CREATE OR REPLACE FUNCTION public.audit_book_department() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE dept text; BEGIN IF current_setting('app.skip_book_audit', true) = '1' THEN RETURN NEW; END IF; IF NEW.kind <> 'book' THEN RETURN NEW; END IF; dept:=NULLIF(NEW.payload->>'department',''); IF dept IS NULL THEN RETURN NEW; END IF; IF TG_OP='INSERT' OR OLD.payload->>'department' IS DISTINCT FROM dept THEN IF NOT EXISTS(SELECT 1 FROM public.book_movements WHERE book_id=NEW.id AND department=dept AND left_at IS NULL) THEN UPDATE public.book_movements SET left_at=now() WHERE book_id=NEW.id AND left_at IS NULL; INSERT INTO public.book_movements(book_id,department,actor_id) VALUES(NEW.id,dept,auth.uid()); END IF; END IF; RETURN NEW; END $$;

CREATE FUNCTION public._move_book(_book uuid, _station text, _department text, _unit uuid, _status text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM set_config('app.skip_book_audit', '1', true);
  UPDATE public.book_movements SET left_at = now() WHERE book_id = _book AND left_at IS NULL;
  IF _station <> 'archived' THEN
    INSERT INTO public.book_movements(book_id, department, actor_id, unit_id, station) VALUES (_book, _department, auth.uid(), _unit, _station);
  END IF;
  UPDATE public.erp_records SET payload = payload || jsonb_build_object('department', _department, 'stage', _station, 'status', _status)
    || CASE WHEN _unit IS NOT NULL THEN jsonb_build_object('unit_id', _unit::text) ELSE '{}'::jsonb END
    WHERE id = _book;
  UPDATE public.erp_records SET payload = payload || jsonb_build_object('department', _department, 'status', _status)
    WHERE kind = 'book' AND payload->>'parent_id' = _book::text;
  PERFORM set_config('app.skip_book_audit', '0', true);
END $$;
REVOKE ALL ON FUNCTION public._move_book(uuid, text, text, uuid, text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.next_book_serial(_field text, _unit uuid DEFAULT NULL) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE y text := to_char(now() AT TIME ZONE 'Asia/Baghdad', 'YYYY'); n int;
BEGIN
  IF _field NOT IN ('in_number', 'out_number', 'reply_number') THEN RAISE EXCEPTION 'حقل غير صالح'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = auth.uid()) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  SELECT COALESCE(MAX(split_part(payload->>_field, '/', 2)::int), 0) + 1 INTO n FROM public.erp_records
    WHERE kind = 'book' AND payload->>_field ~ ('^' || y || '/[0-9]{1,9}$') AND (_unit IS NULL OR payload->>'unit_id' = _unit::text);
  RETURN y || '/' || n;
END $$;

CREATE FUNCTION public.register_incoming(_subject text, _source text, _source_number text, _source_date text, _in_number text, _in_date text, _priority text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE num text; d text; new_id uuid;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.is_registry()) THEN RAISE EXCEPTION 'تسجيل الوارد من صلاحية الإدارية أو المدير'; END IF;
  IF COALESCE(trim(_subject), '') = '' OR COALESCE(trim(_source), '') = '' THEN RAISE EXCEPTION 'أدخل موضوع الكتاب والجهة المرسلة'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('municipal_book_serial'));
  num := COALESCE(NULLIF(trim(_in_number), ''), public.next_book_serial('in_number'));
  d := COALESCE(NULLIF(trim(_in_date), ''), to_char(now() AT TIME ZONE 'Asia/Baghdad', 'YYYY-MM-DD'));
  IF d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR length(num) > 30 THEN RAISE EXCEPTION 'رقم أو تاريخ غير صالح'; END IF;
  IF EXISTS(SELECT 1 FROM public.erp_records WHERE kind = 'book' AND payload->>'in_number' = num) THEN RAISE EXCEPTION 'رقم الوارد % مستخدم لكتاب آخر', num; END IF;
  PERFORM set_config('app.skip_book_audit', '1', true);
  INSERT INTO public.erp_records(kind, name, payload) VALUES ('book', trim(_subject), jsonb_build_object(
    'number', num, 'in_number', num, 'in_date', d, 'date', d, 'source', trim(_source),
    'source_number', COALESCE(trim(_source_number), ''), 'source_date', COALESCE(trim(_source_date), ''),
    'type', 'وارد', 'status', 'قيد الإجراء', 'priority', CASE WHEN _priority = 'عاجل' THEN 'عاجل' ELSE 'عادي' END,
    'department', 'الإدارية • الوارد', 'stage', 'registry_in')) RETURNING id INTO new_id;
  INSERT INTO public.book_movements(book_id, department, actor_id, station, seen_at) VALUES (new_id, 'الإدارية • الوارد', auth.uid(), 'registry_in', now());
  PERFORM set_config('app.skip_book_audit', '0', true);
  RETURN new_id;
END $$;

CREATE FUNCTION public.update_incoming_number(_book uuid, _in_number text, _in_date text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.erp_records;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.is_registry()) THEN RAISE EXCEPTION 'تعديل رقم الوارد من صلاحية الإدارية أو المدير'; END IF;
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'registry_in' THEN RAISE EXCEPTION 'الكتاب ليس في شعبة الوارد'; END IF;
  IF COALESCE(trim(_in_number), '') = '' OR length(trim(_in_number)) > 30 OR COALESCE(_in_date, '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'رقم أو تاريخ غير صالح'; END IF;
  IF EXISTS(SELECT 1 FROM public.erp_records WHERE kind = 'book' AND id <> _book AND payload->>'in_number' = trim(_in_number)) THEN RAISE EXCEPTION 'رقم الوارد % مستخدم لكتاب آخر', trim(_in_number); END IF;
  UPDATE public.erp_records SET payload = payload || jsonb_build_object('number', trim(_in_number), 'in_number', trim(_in_number), 'in_date', _in_date, 'date', _in_date) WHERE id = _book;
END $$;

CREATE FUNCTION public.send_to_director(_book uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.erp_records;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.is_registry()) THEN RAISE EXCEPTION 'الإحالة للمدير من صلاحية الإدارية'; END IF;
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'registry_in' THEN RAISE EXCEPTION 'الكتاب ليس في شعبة الوارد'; END IF;
  PERFORM public._move_book(_book, 'director', 'المدير', NULL, 'بانتظار التوقيع');
END $$;

CREATE FUNCTION public.director_refer(_book uuid, _unit uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.erp_records; unit_name text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'الإحالة للأقسام والقطاعات من صلاحية المدير'; END IF;
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'director' THEN RAISE EXCEPTION 'الكتاب ليس عند المدير'; END IF;
  SELECT name INTO unit_name FROM public.erp_records WHERE id = _unit AND kind IN ('sector', 'department');
  IF unit_name IS NULL THEN RAISE EXCEPTION 'اختر قسماً أو قطاعاً'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.book_signatures WHERE book_id = _book AND user_id = auth.uid() AND kind = 'signature') THEN RAISE EXCEPTION 'وقّع الكتاب قبل إحالته'; END IF;
  PERFORM public._move_book(_book, 'unit', unit_name, _unit, 'قيد الإجراء');
END $$;

CREATE FUNCTION public.save_reply(_book uuid, _subject text, _body text, _number text, _date text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.erp_records; u uuid; unit_name text; reply_id uuid; num text; d text; data jsonb;
BEGIN
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'unit' THEN RAISE EXCEPTION 'الكتاب ليس لدى القسم أو القطاع'; END IF;
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.my_unit()::text = b.payload->>'unit_id') THEN RAISE EXCEPTION 'الكتاب محال إلى جهة أخرى'; END IF;
  IF COALESCE(trim(_subject), '') = '' THEN RAISE EXCEPTION 'أدخل موضوع الكتاب الجديد'; END IF;
  u := (b.payload->>'unit_id')::uuid;
  SELECT name INTO unit_name FROM public.erp_records WHERE id = u;
  SELECT id INTO reply_id FROM public.erp_records WHERE kind = 'book' AND payload->>'parent_id' = _book::text;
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
END $$;

CREATE FUNCTION public.unit_return(_book uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.erp_records; reply_id uuid;
BEGIN
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'unit' THEN RAISE EXCEPTION 'الكتاب ليس لدى القسم أو القطاع'; END IF;
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.my_unit()::text = b.payload->>'unit_id') THEN RAISE EXCEPTION 'الكتاب محال إلى جهة أخرى'; END IF;
  SELECT id INTO reply_id FROM public.erp_records WHERE kind = 'book' AND payload->>'parent_id' = _book::text;
  IF reply_id IS NULL THEN RAISE EXCEPTION 'أنشئ الكتاب الجديد وأرفقه بالكتاب الأصلي أولاً'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.book_signatures WHERE book_id = reply_id AND user_id = auth.uid() AND kind = 'signature') THEN RAISE EXCEPTION 'وقّع الكتاب الجديد قبل إرساله للمدير'; END IF;
  PERFORM public._move_book(_book, 'director_sign', 'المدير', NULL, 'بانتظار التوقيع');
END $$;

CREATE FUNCTION public.director_approve(_book uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.erp_records; reply_id uuid;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'التوقيع النهائي من صلاحية المدير'; END IF;
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'director_sign' THEN RAISE EXCEPTION 'الكتاب ليس بانتظار توقيع المدير'; END IF;
  SELECT id INTO reply_id FROM public.erp_records WHERE kind = 'book' AND payload->>'parent_id' = _book::text;
  IF reply_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.book_signatures WHERE book_id = reply_id AND user_id = auth.uid() AND kind = 'signature') THEN RAISE EXCEPTION 'وقّع الكتاب الصادر قبل إحالته للإدارية'; END IF;
  PERFORM public._move_book(_book, 'registry_out', 'الإدارية • الصادر', NULL, 'قيد الإجراء');
END $$;

CREATE FUNCTION public.issue_outgoing(_book uuid, _out_number text, _out_date text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.erp_records; reply_id uuid; num text; d text;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.is_registry()) THEN RAISE EXCEPTION 'إصدار الكتاب من صلاحية الإدارية'; END IF;
  SELECT * INTO b FROM public.erp_records WHERE id = _book AND kind = 'book' FOR UPDATE;
  IF NOT FOUND OR b.payload->>'stage' IS DISTINCT FROM 'registry_out' THEN RAISE EXCEPTION 'الكتاب ليس في شعبة الصادر'; END IF;
  SELECT id INTO reply_id FROM public.erp_records WHERE kind = 'book' AND payload->>'parent_id' = _book::text;
  IF reply_id IS NULL THEN RAISE EXCEPTION 'لا يوجد كتاب صادر مرفق'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('municipal_book_serial'));
  num := COALESCE(NULLIF(trim(_out_number), ''), public.next_book_serial('out_number'));
  d := COALESCE(NULLIF(trim(_out_date), ''), to_char(now() AT TIME ZONE 'Asia/Baghdad', 'YYYY-MM-DD'));
  IF d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR length(num) > 30 THEN RAISE EXCEPTION 'رقم أو تاريخ غير صالح'; END IF;
  IF EXISTS(SELECT 1 FROM public.erp_records WHERE kind = 'book' AND id <> reply_id AND payload->>'out_number' = num) THEN RAISE EXCEPTION 'رقم الصادر % مستخدم لكتاب آخر', num; END IF;
  PERFORM public._move_book(_book, 'archived', 'الأرشيف', NULL, 'مكتمل');
  PERFORM set_config('app.skip_book_audit', '1', true);
  UPDATE public.erp_records SET payload = payload || jsonb_build_object('out_number', num, 'out_date', d, 'number', num, 'date', d, 'stage', 'archived', 'archived_at', now()::text) WHERE id = reply_id;
  UPDATE public.erp_records SET payload = payload || jsonb_build_object('archived_at', now()::text) WHERE id = _book;
  PERFORM set_config('app.skip_book_audit', '0', true);
END $$;

CREATE FUNCTION public.mark_movement_seen(_movement uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.book_movements m SET seen_at = now() WHERE m.id = _movement AND m.seen_at IS NULL AND (
    (m.station IN ('registry_in', 'registry_out') AND (public.is_registry() OR public.has_role(auth.uid(), 'admin')))
    OR (m.station IN ('director', 'director_sign') AND public.has_role(auth.uid(), 'admin'))
    OR (m.station = 'unit' AND m.unit_id = public.my_unit()));
END $$;

REVOKE EXECUTE ON FUNCTION public.next_book_serial(text, uuid), public.register_incoming(text, text, text, text, text, text, text), public.update_incoming_number(uuid, text, text), public.send_to_director(uuid), public.director_refer(uuid, uuid), public.save_reply(uuid, text, text, text, text), public.unit_return(uuid), public.director_approve(uuid), public.issue_outgoing(uuid, text, text), public.mark_movement_seen(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.next_book_serial(text, uuid), public.register_incoming(text, text, text, text, text, text, text), public.update_incoming_number(uuid, text, text), public.send_to_director(uuid), public.director_refer(uuid, uuid), public.save_reply(uuid, text, text, text, text), public.unit_return(uuid), public.director_approve(uuid), public.issue_outgoing(uuid, text, text), public.mark_movement_seen(uuid) TO authenticated, service_role;

UPDATE public.erp_records SET payload = payload || jsonb_build_object('in_number', payload->>'number', 'in_date', payload->>'date', 'type', COALESCE(payload->>'type', 'وارد'))
  WHERE kind = 'book' AND NOT payload ? 'in_number' AND COALESCE(payload->>'type', 'وارد') <> 'صادر';
UPDATE public.erp_records SET payload = payload || '{"stage":"director"}'::jsonb
  WHERE kind = 'book' AND payload->>'department' = 'المدير' AND payload->>'status' IS DISTINCT FROM 'مكتمل';
UPDATE public.erp_records SET payload = payload || '{"stage":"registry_in"}'::jsonb
  WHERE kind = 'book' AND payload->>'department' = 'الإدارية • الوارد' AND payload->>'status' IS DISTINCT FROM 'مكتمل';
UPDATE public.erp_records e SET payload = e.payload || jsonb_build_object('stage', 'unit', 'unit_id', u.id::text)
  FROM public.erp_records u WHERE e.kind = 'book' AND u.kind IN ('sector', 'department') AND u.name = e.payload->>'department' AND e.payload->>'status' IS DISTINCT FROM 'مكتمل';
UPDATE public.book_movements m SET unit_id = u.id FROM public.erp_records u WHERE u.kind IN ('sector', 'department') AND u.name = m.department;
UPDATE public.book_movements m SET station = e.payload->>'stage', seen_at = m.entered_at
  FROM public.erp_records e WHERE e.id = m.book_id AND m.left_at IS NULL AND e.payload ? 'stage';