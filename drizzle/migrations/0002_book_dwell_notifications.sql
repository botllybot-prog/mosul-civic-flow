CREATE TABLE public.book_alert_rules (
 user_id uuid PRIMARY KEY, threshold_minutes integer NOT NULL CHECK (threshold_minutes > 0), enabled boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.book_alert_rules TO authenticated;
GRANT ALL ON public.book_alert_rules TO service_role;
ALTER TABLE public.book_alert_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY director_rule_read ON public.book_alert_rules FOR SELECT TO authenticated USING (user_id=(select auth.uid()) AND (select public.has_role((select auth.uid()),'admin')));
CREATE POLICY director_rule_insert ON public.book_alert_rules FOR INSERT TO authenticated WITH CHECK (user_id=(select auth.uid()) AND (select public.has_role((select auth.uid()),'admin')));
CREATE POLICY director_rule_update ON public.book_alert_rules FOR UPDATE TO authenticated USING (user_id=(select auth.uid()) AND (select public.has_role((select auth.uid()),'admin'))) WITH CHECK (user_id=(select auth.uid()) AND (select public.has_role((select auth.uid()),'admin')));
CREATE TABLE public.book_alerts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, movement_id uuid NOT NULL REFERENCES public.book_movements(id) ON DELETE RESTRICT, book_id uuid NOT NULL, book_name text NOT NULL, book_number text NOT NULL, department text NOT NULL, entered_at timestamptz NOT NULL, threshold_minutes integer NOT NULL, exceeded_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz, UNIQUE(user_id,movement_id)
);
GRANT SELECT ON public.book_alerts TO authenticated;
GRANT UPDATE(read_at) ON public.book_alerts TO authenticated;
GRANT ALL ON public.book_alerts TO service_role;
ALTER TABLE public.book_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY director_alert_read ON public.book_alerts FOR SELECT TO authenticated USING (user_id=(select auth.uid()) AND (select public.has_role((select auth.uid()),'admin')));
CREATE POLICY director_alert_update ON public.book_alerts FOR UPDATE TO authenticated USING (user_id=(select auth.uid()) AND (select public.has_role((select auth.uid()),'admin'))) WITH CHECK (user_id=(select auth.uid()) AND (select public.has_role((select auth.uid()),'admin')));
CREATE INDEX book_alerts_user_created_idx ON public.book_alerts(user_id,created_at DESC);
CREATE INDEX book_alerts_movement_idx ON public.book_alerts(movement_id);
CREATE INDEX book_movements_active_entered_idx ON public.book_movements(entered_at) WHERE left_at IS NULL;
CREATE OR REPLACE FUNCTION public.generate_book_alerts() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE added integer;
BEGIN
 INSERT INTO public.book_alerts(user_id,movement_id,book_id,book_name,book_number,department,entered_at,threshold_minutes,exceeded_at)
 SELECT r.user_id,m.id,m.book_id,b.name,coalesce(b.payload->>'number',''),m.department,m.entered_at,r.threshold_minutes,m.entered_at+make_interval(mins=>r.threshold_minutes)
 FROM public.book_alert_rules r JOIN public.book_movements m ON (m.left_at IS NULL OR m.left_at>=r.created_at) JOIN public.erp_records b ON b.id=m.book_id AND b.kind='book'
 WHERE r.enabled AND public.has_role(r.user_id,'admin') AND coalesce(m.left_at,now()) > m.entered_at+make_interval(mins=>r.threshold_minutes)
 AND NOT EXISTS(SELECT 1 FROM public.book_alerts a WHERE a.user_id=r.user_id AND a.movement_id=m.id)
 ORDER BY m.entered_at LIMIT 500 ON CONFLICT(user_id,movement_id) DO NOTHING;
 GET DIAGNOSTICS added=ROW_COUNT; RETURN added;
END; $$;
REVOKE EXECUTE ON FUNCTION public.generate_book_alerts() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.generate_book_alerts() TO service_role;
CREATE OR REPLACE FUNCTION public.book_alert_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN PERFORM public.generate_book_alerts(); RETURN NEW; END; $$;
REVOKE EXECUTE ON FUNCTION public.book_alert_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER book_alert_rule_saved AFTER INSERT OR UPDATE ON public.book_alert_rules FOR EACH STATEMENT EXECUTE FUNCTION public.book_alert_change();
CREATE TRIGGER book_alert_movement_closed AFTER UPDATE OF left_at ON public.book_movements FOR EACH STATEMENT EXECUTE FUNCTION public.book_alert_change();