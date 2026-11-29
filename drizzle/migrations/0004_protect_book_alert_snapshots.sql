REVOKE ALL ON public.book_alerts FROM anon,authenticated;
GRANT SELECT ON public.book_alerts TO authenticated;
GRANT UPDATE(read_at) ON public.book_alerts TO authenticated;
REVOKE ALL ON public.book_alert_rules FROM anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.book_alert_rules TO authenticated;
CREATE OR REPLACE FUNCTION public.preserve_book_alert_snapshot() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF (to_jsonb(NEW)-'read_at') IS DISTINCT FROM (to_jsonb(OLD)-'read_at') THEN RAISE EXCEPTION 'Alert snapshots are immutable'; END IF; RETURN NEW; END; $$;
REVOKE EXECUTE ON FUNCTION public.preserve_book_alert_snapshot() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER preserve_book_alert_snapshot BEFORE UPDATE ON public.book_alerts FOR EACH ROW EXECUTE FUNCTION public.preserve_book_alert_snapshot();