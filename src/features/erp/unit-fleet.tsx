import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ClientOnly } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { MapPin, Navigation } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { type ERPData, type RecordRow, value } from './model';
import { VehicleIcon, vehicleLabel } from './vehicles';

const FleetMap = lazy(() => import('./map'));

/** Vehicles assigned to a unit or to one of its sections. */
export function unitVehicles(unit: RecordRow, records: RecordRow[]) {
  const names = new Set([unit.name, ...records.filter(r => r.kind === 'department' && r.sector_id === unit.id).map(r => r.name)]);
  return records.filter(r => r.kind === 'vehicle' && names.has(value(r, 'sector')));
}

export function UnitFleet({ data, unit }: { data: ERPData; unit: RecordRow }) {
  const queryClient = useQueryClient();
  const vehicles = useMemo(() => unitVehicles(unit, data.records), [unit, data.records]);
  const locations = useMemo(() => data.locations.filter(l => vehicles.some(v => v.id === l.vehicle_id)), [data.locations, vehicles]);
  const [vehicleId, setVehicleId] = useState('');
  const [sharing, setSharing] = useState(false);
  const watch = useRef<number | null>(null);
  const stop = () => { if (watch.current !== null) navigator.geolocation.clearWatch(watch.current); watch.current = null; setSharing(false); };
  useEffect(() => () => { if (watch.current !== null) navigator.geolocation.clearWatch(watch.current); }, []);
  function share() {
    if (sharing) { stop(); toast.info('توقفت مشاركة الموقع'); return; }
    if (!vehicleId) { toast.error('اختر الآلية المرتبطة بهاتفك أولاً'); return; }
    if (!navigator.geolocation) { toast.error('الموقع غير متاح على هذا الجهاز'); return; }
    watch.current = navigator.geolocation.watchPosition(async position => {
      const { error } = await supabase.from('gps_locations').upsert({ user_id: data.userId, vehicle_id: vehicleId, latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy, updated_at: new Date().toISOString() });
      if (error) { toast.error('تعذر حفظ الموقع'); return; }
      setSharing(true); await queryClient.invalidateQueries({ queryKey: ['municipality-erp'] });
    }, () => { toast.error('تعذر تحديد الموقع. اسمح بالوصول إلى الموقع من الهاتف.'); stop(); }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 });
  }
  return <section className="unit-fleet" aria-label={`آليات ${unit.name}`}>
    <div className="section-heading"><div><h2>آليات {unit.name}<span className="count-label">{vehicles.length}</span></h2><p>موقع كل آلية على الخريطة بصورة تطابق نوعها</p></div></div>
    {vehicles.length === 0 ? <p className="empty-state">لم تُخصص آليات لهذه الجهة بعد. يضيفها المدير من «الآليات والتتبع».</p> : <div className="fleet-layout">
      <div className="map-holder"><ClientOnly fallback={<div className="map-loading">جارٍ تحميل خريطة الموصل…</div>}><Suspense fallback={<div className="map-loading">جارٍ تحميل خريطة الموصل…</div>}><FleetMap locations={locations} vehicles={vehicles}/></Suspense></ClientOnly>
        <span className="map-caption"><MapPin size={14}/>{locations.length ? `${locations.length} آلية ظاهرة على الخريطة` : 'تظهر الآلية على الخريطة عند مشاركة موقع هاتف سائقها'}</span></div>
      <div className="vehicle-list">{vehicles.map(v => { const loc = locations.find(l => l.vehicle_id === v.id); return <div className="vehicle-row" key={v.id}><VehicleIcon vehicle={v}/><div><strong>{v.name}</strong><small>{vehicleLabel(v)} • {value(v, 'plate')} • {value(v, 'driver')}</small><span className="vehicle-status"><span className={`tiny-dot ${loc ? 'green' : 'amber'}`}/>{loc ? `آخر موقع ${new Date(loc.updated_at).toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit' })}` : 'الموقع غير متصل'}</span></div></div>; })}
        <div className="gps-controls"><label className="field">ربط هاتفي بآلية<select value={vehicleId} onChange={e => setVehicleId(e.target.value)} disabled={sharing}><option value="">اختر الآلية</option>{vehicles.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label><Button variant={sharing ? 'destructive' : 'outline'} onClick={share}><Navigation/>{sharing ? 'إيقاف مشاركة الموقع' : 'مشاركة موقع هاتفي'}</Button></div>
      </div>
    </div>}
  </section>;
}
