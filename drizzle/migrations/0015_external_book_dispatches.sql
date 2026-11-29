CREATE TABLE public.external_dispatches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 book_id uuid NOT NULL REFERENCES public.erp_records(id),
 user_id uuid NOT NULL,
 out_number text NOT NULL,
 out_date date NOT NULL,
 recipients jsonb NOT NULL,
 book_snapshot jsonb NOT NULL,
 signatures_snapshot jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.external_dispatches TO authenticated;
GRANT ALL ON public.external_dispatches TO service_role;
ALTER TABLE public.external_dispatches ENABLE ROW LEVEL SECURITY;
CREATE POLICY external_dispatches_read ON public.external_dispatches FOR SELECT TO authenticated USING (((select public.has_role((select auth.uid()),'admin')) OR (select public.is_registry())) AND public.can_see_book(book_id));
CREATE INDEX external_dispatches_book_created_idx ON public.external_dispatches(book_id,created_at DESC);
CREATE INDEX external_dispatches_user_idx ON public.external_dispatches(user_id);
CREATE OR REPLACE FUNCTION public.external_dispatch_save(_book uuid, _agencies uuid[], _number text, _date date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE b public.erp_records; recipient_rows jsonb; sigs jsonb; wanted integer; matched integer; result uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT(public.is_registry() OR public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'الصادر الخارجي من صلاحية المدير والإدارية'; END IF;
 IF NOT public.can_see_book(_book) THEN RAISE EXCEPTION 'ليس لديكم صلاحية الاطلاع على الكتاب'; END IF;
 SELECT * INTO b FROM public.erp_records WHERE id=_book AND kind='book' FOR UPDATE;
 IF NOT FOUND OR b.payload->>'stage'='memo_draft' THEN RAISE EXCEPTION 'اعتمد الكتاب أولاً'; END IF;
 IF length(trim(COALESCE(_number,'')))=0 OR length(_number)>30 OR _date IS NULL THEN RAISE EXCEPTION 'أدخل رقم وتاريخ الصادر'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.book_signatures WHERE book_id=_book AND kind='signature') THEN RAISE EXCEPTION 'يجب أن يكون الكتاب موقعاً قبل تسجيل الصادر الخارجي'; END IF;
 SELECT count(DISTINCT x) INTO wanted FROM unnest(COALESCE(_agencies,'{}'::uuid[])) x;
 SELECT count(*),jsonb_agg(jsonb_build_object('id',id,'name',name,'official_name',official_name) ORDER BY name) INTO matched,recipient_rows FROM public.external_agencies WHERE id=ANY(_agencies);
 IF wanted=0 OR wanted<>matched OR array_position(_agencies,NULL) IS NOT NULL THEN RAISE EXCEPTION 'حدد جهة خارجية واحدة على الأقل'; END IF;
 SELECT COALESCE(jsonb_agg(to_jsonb(s) ORDER BY s.created_at),'[]'::jsonb) INTO sigs FROM public.book_signatures s WHERE s.book_id=_book;
 INSERT INTO public.external_dispatches(book_id,user_id,out_number,out_date,recipients,book_snapshot,signatures_snapshot)
 VALUES(_book,auth.uid(),trim(_number),_date,recipient_rows,to_jsonb(b),sigs) RETURNING id INTO result;
 RETURN result;
END $function$;
REVOKE EXECUTE ON FUNCTION public.external_dispatch_save(uuid,uuid[],text,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.external_dispatch_save(uuid,uuid[],text,date) TO authenticated,service_role;