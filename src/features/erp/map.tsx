import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { type Location, type RecordRow, value } from './model';
import { vehicleKind, vehicleLabel, vehicleSvg } from './vehicles';

const escape = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** Each phone-reported position is drawn with the picture of its vehicle type. */
export default function FleetMap({ locations, vehicles = [] }: { locations: Location[]; vehicles?: RecordRow[] }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current) return;
    const map = L.map(host.current, { scrollWheelZoom: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false }).setView([36.345, 43.145], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(map);
    for (const loc of locations) {
      const vehicle = vehicles.find(v => v.id === loc.vehicle_id);
      const icon = L.divIcon({ className: 'vehicle-marker', iconSize: [46, 46], iconAnchor: [23, 23], popupAnchor: [0, -22], html: vehicleSvg(vehicle ? vehicleKind(vehicle) : 'truck') });
      const title = vehicle ? `${vehicle.name} • ${vehicleLabel(vehicle)}` : 'آلية';
      L.marker([loc.latitude, loc.longitude], { icon, title, alt: title }).addTo(map)
        .bindPopup(`<strong>${escape(vehicle?.name ?? 'آلية')}</strong><br>${escape(vehicle ? `${vehicleLabel(vehicle)} • ${value(vehicle, 'driver')}` : '')}<br>GPS • ${Math.round(loc.accuracy ?? 0)} m`);
    }
    if (locations.length) map.fitBounds(L.latLngBounds(locations.map(l => [l.latitude, l.longitude] as [number, number])), { maxZoom: 15, padding: [40, 40] });
    return () => { map.stop(); map.remove(); };
  }, [locations, vehicles]);
  return <div ref={host} className="fleet-map" aria-label="خريطة مواقع الآليات في الموصل"/>;
}
