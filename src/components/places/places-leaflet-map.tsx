'use client';

import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export type MapPinSource = 'been' | 'want' | 'trip' | 'bucket';

export interface MapPin {
  id: string;
  title: string;
  subtitle: string;
  notes?: string;
  lat: number;
  lng: number;
  source: MapPinSource;
}

interface PlacesLeafletMapProps {
  pins: MapPin[];
  selectedPinId?: string | null;
  onSelectPin?: (pin: MapPin) => void;
}

const DEFAULT_OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || DEFAULT_OSM_TILE_URL;

const SOURCE_STYLE: Record<MapPinSource, { color: string; ring: string; label: string }> = {
  been: { color: '#ffffff', ring: 'rgba(255,255,255,0.4)', label: 'Visited' },
  want: { color: '#fbbf24', ring: 'rgba(251,191,36,0.4)', label: 'Want to Go' },
  trip: { color: '#34d399', ring: 'rgba(52,211,153,0.4)', label: 'Trip / Plan' },
  bucket: { color: '#38bdf8', ring: 'rgba(56,189,248,0.4)', label: 'Bucket List' },
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function PlacesLeafletMap({ pins, selectedPinId, onSelectPin }: PlacesLeafletMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const markerByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const onSelectPinRef = useRef(onSelectPin);
  onSelectPinRef.current = onSelectPin;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [26.5, 77.5],
      zoom: 5,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer(TILE_URL, {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = layerGroup;

    // Ensure tiles resize cleanly on mobile orientation / container layout changes
    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = markersLayerRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();
    markerByIdRef.current.clear();

    if (pins.length === 0) return;

    const bounds = L.latLngBounds([]);

    pins.forEach((pin) => {
      const style = SOURCE_STYLE[pin.source];
      const icon = L.divIcon({
        className: 'ray-leaflet-pin',
        html: `<div style="width:16px;height:16px;border-radius:9999px;background:${style.color};border:2.5px solid #050505;box-shadow:0 0 0 4px ${style.ring},0 4px 12px rgba(0,0,0,0.85);"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
        popupAnchor: [0, -10],
      });

      const marker = L.marker([pin.lat, pin.lng], { icon });
      const popupHtml = `
        <div style="min-width:170px;max-width:240px;font-family:system-ui,sans-serif;color:#111;">
          <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.06em;color:#555;margin-bottom:2px;">${escapeHtml(style.label)}</div>
          <div style="font-size:13px;font-weight:600;margin-bottom:2px;">${escapeHtml(pin.title)}</div>
          <div style="font-size:11px;color:#444;">${escapeHtml(pin.subtitle)}</div>
          ${pin.notes ? `<div style="font-size:11px;color:#666;margin-top:4px;line-height:1.35;">${escapeHtml(pin.notes.slice(0, 120))}${pin.notes.length > 120 ? '...' : ''}</div>` : ''}
        </div>
      `;
      marker.bindPopup(popupHtml);
      marker.on('click', () => {
        onSelectPinRef.current?.(pin);
      });

      marker.addTo(layerGroup);
      markerByIdRef.current.set(pin.id, marker);
      bounds.extend([pin.lat, pin.lng]);
    });

    if (pins.length === 1) {
      map.setView([pins[0].lat, pins[0].lng], 10);
    } else if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
    }
  }, [pins]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedPinId) return;
    const marker = markerByIdRef.current.get(selectedPinId);
    if (marker) {
      const ll = marker.getLatLng();
      map.flyTo(ll, Math.max(map.getZoom(), 9), { duration: 0.7 });
      marker.openPopup();
    }
  }, [selectedPinId]);

  return (
    <div className="ray-osm-dark relative isolate h-72 sm:h-96 w-full overflow-hidden rounded-2xl border border-white/10 bg-[#0A0A0A]">
      <style jsx global>{`
        .ray-osm-dark .leaflet-tile-pane {
          filter: invert(100%) hue-rotate(180deg) brightness(92%) contrast(92%) grayscale(85%);
        }
        .ray-osm-dark .leaflet-control-attribution {
          background: rgba(5, 5, 5, 0.75) !important;
          color: #888 !important;
          font-size: 10px !important;
        }
        .ray-osm-dark .leaflet-control-attribution a {
          color: #bbb !important;
        }
      `}</style>
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}

export default PlacesLeafletMap;
