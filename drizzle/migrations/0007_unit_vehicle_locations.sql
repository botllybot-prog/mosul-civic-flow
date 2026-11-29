CREATE FUNCTION public.my_vehicle_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT v.id FROM public.erp_records v JOIN public.erp_records u ON u.name = v.payload->>'sector'
  WHERE v.kind = 'vehicle' AND u.kind IN ('sector', 'department') AND (u.id = public.my_unit() OR u.sector_id = public.my_unit()) $$;
REVOKE EXECUTE ON FUNCTION public.my_vehicle_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_vehicle_ids() TO authenticated, service_role;
ALTER POLICY gps_read ON public.gps_locations USING (
  user_id = (SELECT auth.uid())
  OR (SELECT public.has_role((SELECT auth.uid()), 'admin'))
  OR vehicle_id IN (SELECT public.my_vehicle_ids()));