CREATE TABLE public.store_fields(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.store_fields TO authenticated;
GRANT ALL ON public.store_fields TO service_role;
ALTER TABLE public.store_fields ENABLE ROW LEVEL SECURITY;
CREATE POLICY store_fields_read ON public.store_fields FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = (SELECT auth.uid())));
CREATE POLICY store_fields_add ON public.store_fields FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY store_fields_remove ON public.store_fields FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE TABLE public.store_items(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL REFERENCES public.erp_records(id) ON DELETE CASCADE,
  name text NOT NULL,
  serial text NOT NULL,
  location text NOT NULL DEFAULT '',
  quantity numeric NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (unit_id, serial)
);
GRANT SELECT ON public.store_items TO authenticated;
GRANT ALL ON public.store_items TO service_role;
ALTER TABLE public.store_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY store_items_read ON public.store_items FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR unit_id = (SELECT public.my_unit()));

CREATE TABLE public.store_movements(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.store_items(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('in', 'out')),
  quantity numeric NOT NULL CHECK (quantity > 0),
  party text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX store_movements_item_idx ON public.store_movements(item_id, created_at DESC);
GRANT SELECT ON public.store_movements TO authenticated;
GRANT ALL ON public.store_movements TO service_role;
ALTER TABLE public.store_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY store_movements_read ON public.store_movements FOR SELECT TO authenticated
  USING (item_id IN (SELECT i.id FROM public.store_items i WHERE (SELECT public.has_role((SELECT auth.uid()), 'admin')) OR i.unit_id = (SELECT public.my_unit())));

CREATE FUNCTION public.store_next_serial(_unit uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT lpad((COALESCE(MAX(serial::int) FILTER (WHERE serial ~ '^[0-9]{1,9}$'), 0) + 1)::text, 4, '0')
  FROM public.store_items WHERE unit_id = _unit AND (public.has_role(auth.uid(), 'admin') OR public.my_unit() = _unit) $$;

CREATE FUNCTION public.store_add_item(_unit uuid, _name text, _serial text, _location text, _quantity numeric, _party text, _extra jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE new_id uuid; num text;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.my_unit() = _unit) THEN RAISE EXCEPTION 'إضافة المواد من صلاحية مسؤول المخازن أو المدير'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.erp_records WHERE id = _unit AND kind IN ('sector', 'department')) THEN RAISE EXCEPTION 'القسم غير موجود'; END IF;
  IF COALESCE(trim(_name), '') = '' OR length(trim(_name)) > 120 THEN RAISE EXCEPTION 'أدخل اسم المادة'; END IF;
  IF _quantity IS NULL OR _quantity < 0 THEN RAISE EXCEPTION 'العدد غير صالح'; END IF;
  IF jsonb_typeof(COALESCE(_extra, '{}'::jsonb)) <> 'object' OR length(COALESCE(_extra, '{}'::jsonb)::text) > 4000 THEN RAISE EXCEPTION 'الحقول الإضافية غير صالحة'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('municipal_store_serial'));
  num := COALESCE(NULLIF(trim(_serial), ''), public.store_next_serial(_unit));
  IF length(num) > 30 THEN RAISE EXCEPTION 'الرقم التسلسلي طويل'; END IF;
  IF EXISTS(SELECT 1 FROM public.store_items WHERE unit_id = _unit AND serial = num) THEN RAISE EXCEPTION 'الرقم التسلسلي % مستخدم لمادة أخرى', num; END IF;
  INSERT INTO public.store_items(unit_id, name, serial, location, quantity, extra)
    VALUES (_unit, trim(_name), num, COALESCE(trim(_location), ''), _quantity, COALESCE(_extra, '{}'::jsonb)) RETURNING id INTO new_id;
  IF _quantity > 0 THEN
    INSERT INTO public.store_movements(item_id, direction, quantity, party, note, user_id) VALUES (new_id, 'in', _quantity, COALESCE(trim(_party), ''), 'إدخال أول', auth.uid());
  END IF;
  RETURN new_id;
END $$;

CREATE FUNCTION public.store_move(_item uuid, _direction text, _quantity numeric, _party text, _note text) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i public.store_items; balance numeric;
BEGIN
  SELECT * INTO i FROM public.store_items WHERE id = _item FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'المادة غير موجودة'; END IF;
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.my_unit() = i.unit_id) THEN RAISE EXCEPTION 'حركة المواد من صلاحية مسؤول المخازن أو المدير'; END IF;
  IF _direction NOT IN ('in', 'out') OR _quantity IS NULL OR _quantity <= 0 THEN RAISE EXCEPTION 'العدد غير صالح'; END IF;
  IF _direction = 'out' AND _quantity > i.quantity THEN RAISE EXCEPTION 'الرصيد المتوفر % فقط', i.quantity; END IF;
  balance := CASE WHEN _direction = 'in' THEN i.quantity + _quantity ELSE i.quantity - _quantity END;
  UPDATE public.store_items SET quantity = balance WHERE id = _item;
  INSERT INTO public.store_movements(item_id, direction, quantity, party, note, user_id) VALUES (_item, _direction, _quantity, COALESCE(trim(_party), ''), COALESCE(trim(_note), ''), auth.uid());
  RETURN balance;
END $$;

REVOKE EXECUTE ON FUNCTION public.store_next_serial(uuid), public.store_add_item(uuid, text, text, text, numeric, text, jsonb), public.store_move(uuid, text, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.store_next_serial(uuid), public.store_add_item(uuid, text, text, text, numeric, text, jsonb), public.store_move(uuid, text, numeric, text, text) TO authenticated, service_role;