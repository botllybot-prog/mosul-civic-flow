import { type RecordRow, value } from './model';

export type VehicleKind = 'garbage' | 'loader' | 'tipper' | 'tanker' | 'pickup' | 'truck';
export const vehicleTypes: { id: VehicleKind; label: string }[] = [
  { id: 'garbage', label: 'كابسة نفايات' },
  { id: 'loader', label: 'شفل' },
  { id: 'tipper', label: 'لوري قلاب' },
  { id: 'tanker', label: 'صهريج' },
  { id: 'pickup', label: 'بيك أب' },
  { id: 'truck', label: 'شاحنة' },
];

/** The picture a vehicle gets: its chosen type, otherwise read from its name. */
export function vehicleKind(vehicle: RecordRow): VehicleKind {
  const text = `${value(vehicle, 'type')} ${vehicle.name}`;
  if (/كابسة|نفايات/.test(text)) return 'garbage';
  if (/شفل|جرافة|لودر/.test(text)) return 'loader';
  if (/قلاب|أنقاض|انقاض/.test(text)) return 'tipper';
  if (/صهريج|حوضية|تنكر/.test(text)) return 'tanker';
  if (/بيك|بكب/.test(text)) return 'pickup';
  return 'truck';
}
export const vehicleLabel = (vehicle: RecordRow) => vehicleTypes.find(t => t.id === vehicleKind(vehicle))?.label ?? 'شاحنة';

const wheels = (a: number, b: number, r = 4) => `<circle cx="${a}" cy="26" r="${r}"/><circle cx="${b}" cy="26" r="${r}"/><circle cx="${a}" cy="26" r="${r / 2.6}" fill="#fff"/><circle cx="${b}" cy="26" r="${r / 2.6}" fill="#fff"/>`;
const cab = '<path d="M2 24V14l5-6h8v16z"/><path d="M5 14l3-4h4v4z" fill="#fff"/>';
const shapes: Record<VehicleKind, string> = {
  garbage: `${cab}<path d="M17 5h20l9 8v11H17z"/><path d="M22 8v13M27 8v13M32 8v13" stroke="#fff" stroke-width="1.4"/><path d="M38 9l5 5v7h-5z" fill="#fff" opacity=".55"/>${wheels(10, 37)}`,
  loader: `<path d="M20 3h12v10H20z"/><path d="M23 5h7v6h-7z" fill="#fff"/><path d="M16 13h28v9H16z"/><path d="M18 15L8 19" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M1 15h9l-2 11H3z"/>${wheels(20, 39, 5)}`,
  tipper: `${cab}<path d="M17 21L43 6l3 5v10z"/><path d="M24 22l6-7" stroke="currentColor" stroke-width="2"/><path d="M17 22h29v2H17z"/>${wheels(10, 38)}`,
  tanker: `${cab}<rect x="17" y="7" width="29" height="15" rx="7.5"/><path d="M24 7v15M39 7v15" stroke="#fff" stroke-width="1.3"/><rect x="29" y="4" width="5" height="3" rx="1"/><path d="M17 22h29v2H17z"/>${wheels(10, 38)}`,
  pickup: `<path d="M2 24v-7l7-1 4-7h11v8h22v7z"/><path d="M11 16l3-5h8v5z" fill="#fff"/>${wheels(11, 37)}`,
  truck: `${cab}<path d="M17 7h29v17H17z"/><path d="M17 12h29" stroke="#fff" stroke-width="1.3"/>${wheels(10, 38)}`,
};
/** Side-view drawing of the vehicle type, coloured by the surrounding text colour. */
export const vehicleSvg = (kind: VehicleKind) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 32" fill="currentColor" aria-hidden="true">${shapes[kind]}</svg>`;

export function VehicleIcon({ vehicle }: { vehicle: RecordRow }) {
  return <span className="vehicle-icon vehicle-picture" role="img" aria-label={vehicleLabel(vehicle)} dangerouslySetInnerHTML={{ __html: vehicleSvg(vehicleKind(vehicle)) }}/>;
}
