'use client';
import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Polyline, TileLayer, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

export interface MapStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
  mode: string | null;
}

const DASH: Record<string, string | undefined> = { walk: '2 6', bike: '8 6', flight: '1 8' };
const COLOR: Record<string, string> = {
  car: '#1B1464',
  bus: '#F59E0B',
  train: '#0F7B4A',
  flight: '#7C3AED',
  bike: '#0891B2',
  walk: '#C5221F',
};

const pin = (n: number) =>
  L.divIcon({
    className: 'ts-pin',
    html: '<span>' + n + '</span>',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });

function Fit({ pts }: { pts: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (!pts.length) return;
    if (pts.length === 1) {
      map.setView(pts[0], 12);
      return;
    }
    map.fitBounds(pts, { padding: [32, 32] });
  }, [pts, map]);
  return null;
}

export default function RouteMap({ stops }: { stops: MapStop[] }) {
  const pts = useMemo(() => stops.map((s) => [s.lat, s.lng] as [number, number]), [stops]);

  if (stops.length === 0) {
    return (
      <div className="flex h-72 w-full items-center justify-center rounded-xl border border-border bg-muted/40 px-6 text-center text-sm text-muted-foreground">
        No stops have coordinates yet. Use &ldquo;Find on map&rdquo; to place them.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <MapContainer center={pts[0]} zoom={5} scrollWheelZoom={false} className="h-72 w-full">
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          maxZoom={19}
        />
        {stops.map((s, i) => (
          <Marker key={s.id} position={[s.lat, s.lng]} icon={pin(i + 1)} title={s.name} />
        ))}
        {stops.slice(0, -1).map((s, i) => (
          <Polyline
            key={s.id}
            positions={[pts[i], pts[i + 1]]}
            pathOptions={{
              color: COLOR[s.mode ?? 'car'],
              dashArray: DASH[s.mode ?? 'car'],
              weight: 4,
              opacity: 0.9,
            }}
          />
        ))}
        <Fit pts={pts} />
      </MapContainer>
    </div>
  );
}
