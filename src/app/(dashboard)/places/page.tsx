'use client';

import React, { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Plus, MapPin, Compass, Star, Heart, Map as MapIcon, ArrowRight } from 'lucide-react';
import { useApp } from '@/stores/app-context';
import { Place, Trip, BucketListItem } from '@/types';
import { placeService } from '@/services/place.service';
import { tripService } from '@/services/trip.service';
import { bucketListService } from '@/services/bucketList.service';
import { ScrollableTabs } from '@/components/ui/scrollable-tabs';
import { Modal } from '@/components/ui/modal';
import { formatDate } from '@/lib/date-utils';
import type { MapPin as LeafletMapPin } from '@/components/places/places-leaflet-map';

const PlacesLeafletMap = dynamic(
  () => import('@/components/places/places-leaflet-map'),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-72 sm:h-96 w-full items-center justify-center rounded-2xl border border-white/10 bg-[#0A0A0A] text-xs font-mono text-[#777777]">
        Loading interactive map...
      </div>
    ),
  }
);

const KNOWN_COORDS: Record<string, [number, number]> = {
  kamrunag: [31.4986, 77.0886],
  rohanda: [31.4986, 77.0886],
  manali: [32.2432, 77.1892],
  kashmir: [34.0837, 74.7973],
  srinagar: [34.0837, 74.7973],
  vrindavan: [27.5806, 77.7006],
  kedarnath: [30.7346, 79.0669],
  shimla: [31.1048, 77.1734],
  dharamshala: [32.219, 76.3234],
  delhi: [28.6139, 77.209],
  mumbai: [19.076, 72.8777],
  goa: [15.2993, 74.124],
  jaipur: [26.9124, 75.7873],
  udaipur: [24.5854, 73.7125],
  rishikesh: [30.0869, 78.2676],
  varanasi: [25.3176, 82.9739],
  ladakh: [34.1526, 77.5771],
  leh: [34.1526, 77.5771],
  paris: [48.8566, 2.3522],
  positano: [40.6281, 14.485],
  amalfi: [40.6333, 14.6029],
  florence: [43.7696, 11.2558],
  london: [51.5074, -0.1278],
  tokyo: [35.6762, 139.6503],
};

function resolveCoords(text: string, explicit?: { lat: number; lng: number }): [number, number] | null {
  if (explicit && typeof explicit.lat === 'number' && typeof explicit.lng === 'number') {
    return [explicit.lat, explicit.lng];
  }
  const lower = text.toLowerCase();
  for (const [key, coords] of Object.entries(KNOWN_COORDS)) {
    if (lower.includes(key)) return coords;
  }
  return null;
}

export default function PlacesPage() {
  const { user, openMediaViewer, triggerHeartEffect } = useApp();
  const [allPlaces, setAllPlaces] = useState<Place[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [bucketItems, setBucketItems] = useState<BucketListItem[]>([]);
  const [activeTab, setActiveTab] = useState<'All' | 'Been' | 'WantToGo' | 'TripsPlans'>('All');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [geocodedCache, setGeocodedCache] = useState<Record<string, [number, number]>>({});

  // Form state
  const [newName, setNewName] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newCountry, setNewCountry] = useState('');
  const [newCat, setNewCat] = useState<'Been' | 'WantToGo'>('Been');
  const [newNotes, setNewNotes] = useState('');
  const [newPhoto, setNewPhoto] = useState('');
  const [newVisitedDate, setNewVisitedDate] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('ray_places_geocode_v1');
        if (stored) setGeocodedCache(JSON.parse(stored));
      } catch {
        // ignore
      }
    }

    placeService.getPlaces().then(res => setAllPlaces(res.data ?? []));
    tripService.getTrips().then(res => setTrips(res.data ?? []));
    bucketListService.getItems().then(res => setBucketItems(res.data ?? []));

    const unsubPlaces = placeService.subscribe(updated => setAllPlaces(updated));
    const unsubTrips = tripService.subscribe(updated => setTrips(updated));
    const unsubBucket = bucketListService.subscribe(updated => setBucketItems(updated));

    return () => {
      unsubPlaces();
      unsubTrips();
      unsubBucket();
    };
  }, []);

  const beenPlaces = useMemo(() => allPlaces.filter(p => p.category === 'Been'), [allPlaces]);
  const wantPlaces = useMemo(() => allPlaces.filter(p => p.category === 'WantToGo'), [allPlaces]);
  const completedTrips = useMemo(() => trips.filter(t => t.status === 'completed'), [trips]);
  const plannedTrips = useMemo(() => trips.filter(t => t.status !== 'completed'), [trips]);
  const completedBuckets = useMemo(
    () => bucketItems.filter(b => b.location && b.isCompleted),
    [bucketItems]
  );
  const plannedBuckets = useMemo(
    () => bucketItems.filter(b => b.location && !b.isCompleted),
    [bucketItems]
  );

  const places = useMemo(() => {
    if (activeTab === 'All') return allPlaces;
    if (activeTab === 'Been') return beenPlaces;
    if (activeTab === 'WantToGo') return wantPlaces;
    return [];
  }, [allPlaces, beenPlaces, wantPlaces, activeTab]);

  const tabTrips = useMemo(() => {
    if (activeTab === 'All' || activeTab === 'TripsPlans') return trips;
    if (activeTab === 'Been') return completedTrips;
    return plannedTrips;
  }, [activeTab, trips, completedTrips, plannedTrips]);

  const tabBuckets = useMemo(() => {
    if (activeTab === 'All' || activeTab === 'TripsPlans') return bucketItems.filter(b => b.location);
    if (activeTab === 'Been') return completedBuckets;
    return plannedBuckets;
  }, [activeTab, bucketItems, completedBuckets, plannedBuckets]);

  // Geocode any custom place/trip/bucket location not in KNOWN_COORDS via OpenStreetMap Nominatim
  useEffect(() => {
    const queries = new Set<string>();
    allPlaces.forEach(p => {
      const label = `${p.name}, ${p.city}, ${p.country}`;
      if (!resolveCoords(label, p.coordinates) && !geocodedCache[label]) {
        queries.add(label);
      }
    });
    bucketItems.forEach(b => {
      if (b.location && !resolveCoords(b.location) && !geocodedCache[b.location]) {
        queries.add(b.location);
      }
    });

    if (queries.size === 0) return;

    let cancelled = false;
    (async () => {
      const next: Record<string, [number, number]> = {};
      for (const q of Array.from(queries).slice(0, 6)) {
        try {
          const resp = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`
          );
          const data = await resp.json();
          if (Array.isArray(data) && data[0]?.lat && data[0]?.lon) {
            next[q] = [parseFloat(data[0].lat), parseFloat(data[0].lon)];
          }
        } catch {
          // ignore network errors
        }
      }
      if (!cancelled && Object.keys(next).length > 0) {
        setGeocodedCache(prev => {
          const merged = { ...prev, ...next };
          try {
            localStorage.setItem('ray_places_geocode_v1', JSON.stringify(merged));
          } catch {
            // ignore
          }
          return merged;
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [allPlaces, bucketItems, geocodedCache]);

  const mapPins = useMemo<LeafletMapPin[]>(() => {
    const pins: LeafletMapPin[] = [];

    allPlaces.forEach(p => {
      const label = `${p.name}, ${p.city}, ${p.country}`;
      const coords = resolveCoords(label, p.coordinates) || geocodedCache[label];
      if (!coords) return;
      pins.push({
        id: `place_${p.id}`,
        title: p.name,
        subtitle: `${p.city}, ${p.country}`,
        notes: p.notes,
        lat: coords[0],
        lng: coords[1],
        source: p.category === 'Been' ? 'been' : 'want',
      });
    });

    trips.forEach(t => {
      if (Array.isArray(t.locations) && t.locations.length > 0) {
        t.locations.forEach((loc: any) => {
          const lat = typeof loc.lat === 'number' ? loc.lat : loc.coordinates?.lat;
          const lng = typeof loc.lng === 'number' ? loc.lng : loc.coordinates?.lng;
          if (typeof lat === 'number' && typeof lng === 'number') {
            pins.push({
              id: `trip_${t.id}_${loc.id}`,
              title: t.title,
              subtitle: loc.highlight || loc.notes || loc.name || t.destination,
              notes: t.notes,
              lat,
              lng,
              source: 'trip',
            });
          }
        });
      } else {
        const coords = resolveCoords(t.destination || t.title) || geocodedCache[t.destination];
        if (coords) {
          pins.push({
            id: `trip_${t.id}`,
            title: t.title,
            subtitle: t.destination,
            notes: t.notes,
            lat: coords[0],
            lng: coords[1],
            source: 'trip',
          });
        }
      }
    });

    bucketItems.forEach(b => {
      if (!b.location) return;
      const coords = resolveCoords(b.location) || geocodedCache[b.location];
      if (!coords) return;
      pins.push({
        id: `bucket_${b.id}`,
        title: b.title,
        subtitle: b.location,
        notes: b.description,
        lat: coords[0],
        lng: coords[1],
        source: 'bucket',
      });
    });

    return pins;
  }, [allPlaces, trips, bucketItems, geocodedCache]);

  const visibleMapPins = useMemo(() => {
    if (activeTab === 'All') return mapPins;
    if (activeTab === 'Been') {
      return mapPins.filter(p => p.source === 'been');
    }
    if (activeTab === 'WantToGo') {
      return mapPins.filter(p => p.source === 'want' || p.source === 'trip' || p.source === 'bucket');
    }
    return mapPins.filter(p => p.source === 'trip' || p.source === 'bucket');
  }, [mapPins, activeTab]);

  const handleCreatePlace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newCity.trim()) return;

    await placeService.addPlace({
      name: newName.trim(),
      city: newCity.trim(),
      country: newCountry.trim() || 'Worldwide',
      category: newCat,
      photos: [newPhoto || 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=800&auto=format&fit=crop&q=80'],
      notes: newNotes.trim() || undefined,
      dateVisited: newVisitedDate ? new Date(newVisitedDate).toISOString() : undefined,
      isFavorite: false,
      rating: 5,
      addedById: user.id,
    });

    setIsAddModalOpen(false);
    setNewName('');
    setNewCity('');
    setNewCountry('');
    setNewNotes('');
    setNewPhoto('');
  };

  const handleToggleFavorite = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    await placeService.toggleFavorite(id);
    triggerHeartEffect();
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-8 py-6 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase text-[#777777] mb-1">
            <MapPin className="h-3.5 w-3.5 text-white" />
            <span>Geo Sanctuary</span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-light text-white">Our Places</h1>
          <p className="text-xs sm:text-sm text-[#777777] font-light">
            Pinning everywhere we have walked and everywhere we yearn to explore
          </p>
        </div>

        <button
          onClick={() => setIsAddModalOpen(true)}
          className="clay-btn clay-btn-primary px-5 py-2.5 text-xs font-medium flex items-center gap-2"
        >
          <Plus className="h-4 w-4" />
          Add Location
        </button>
      </div>

      {/* Tabs */}
      <ScrollableTabs>
        <button
          onClick={() => setActiveTab('All')}
          className={`clay-pill shrink-0 whitespace-nowrap ${activeTab === 'All' ? 'active' : 'text-[#888888] hover:text-white'}`}
        >
          All ({allPlaces.length + trips.length + bucketItems.filter(b => b.location).length})
        </button>
        <button
          onClick={() => setActiveTab('Been')}
          className={`clay-pill shrink-0 whitespace-nowrap ${activeTab === 'Been' ? 'active' : 'text-[#888888] hover:text-white'}`}
        >
          Places We&apos;ve Been ({beenPlaces.length + completedTrips.length + completedBuckets.length})
        </button>
        <button
          onClick={() => setActiveTab('WantToGo')}
          className={`clay-pill shrink-0 whitespace-nowrap ${activeTab === 'WantToGo' ? 'active' : 'text-[#888888] hover:text-white'}`}
        >
          Places We Want To Go ({wantPlaces.length + plannedTrips.length + plannedBuckets.length})
        </button>
        <button
          onClick={() => setActiveTab('TripsPlans')}
          className={`clay-pill shrink-0 whitespace-nowrap ${activeTab === 'TripsPlans' ? 'active' : 'text-[#888888] hover:text-white'}`}
        >
          Trips &amp; Bucket List ({trips.length + bucketItems.filter(b => b.location).length})
        </button>
      </ScrollableTabs>

      {/* Interactive Leaflet Map */}
      <div className="relative w-full rounded-3xl overflow-hidden border border-white/10 bg-[#0A0A0A] shadow-inner p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-mono text-[#AAAAAA]">
            <MapIcon className="h-4 w-4 text-white shrink-0" />
            <span>Interactive Couple Map (Leaflet)</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-[#888888]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-white" /> Visited
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-400" /> Want to Go
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400" /> Trips &amp; Plans
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-sky-400" /> Bucket List
            </span>
          </div>
        </div>

        <PlacesLeafletMap
          pins={visibleMapPins}
          selectedPinId={selectedPinId}
          onSelectPin={(pin) => setSelectedPinId(pin.id)}
        />

        {visibleMapPins.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {visibleMapPins.map((pin, idx) => (
              <button
                key={pin.id}
                type="button"
                onClick={() => setSelectedPinId(pin.id)}
                className={`flex items-center gap-2 rounded-2xl border px-3 py-1.5 text-left transition-all ${
                  selectedPinId === pin.id
                    ? 'bg-white/10 border-white/40'
                    : 'bg-[#141414] border-white/10 hover:border-white/25'
                }`}
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-black text-[10px] font-mono font-semibold">
                  {idx + 1}
                </span>
                <div className="min-w-0">
                  <span className="font-serif text-xs text-white block truncate max-w-[180px]">{pin.title}</span>
                  <span className="text-[10px] font-mono text-[#777777] block truncate max-w-[180px]">{pin.subtitle}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Places / Trips & Bucket List Cards Grid */}
      {places.length === 0 && tabTrips.length === 0 && tabBuckets.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-[#0F0F0F] p-8 sm:p-12 text-center max-w-lg mx-auto space-y-4 shadow-xl">
          <div className="h-14 w-14 rounded-full bg-white/5 border border-white/10 flex items-center justify-center mx-auto text-white">
            <Compass className="h-6 w-6 text-white" />
          </div>
          <h3 className="font-serif text-xl text-white">
            {activeTab === 'Been' ? 'Our Story Begins Before Our First Footstep' : 'Our Travel Bucket List Is Waiting'}
          </h3>
          <p className="text-xs sm:text-sm text-[#888888] leading-relaxed">
            {activeTab === 'Been'
              ? 'We have not met in person yet, but every road, valley, and sunset in India is waiting for us. When we take our first trip together, our real memories will live right here.'
              : 'Add the dream destinations across India — from Kedarnath & Vrindavan to Manali & Kashmir — that we dream of exploring hand in hand.'}
          </p>
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="clay-btn clay-btn-primary px-5 py-2 text-xs font-medium inline-flex items-center gap-2"
          >
            <Plus className="h-4 w-4" />
            {activeTab === 'Been' ? 'Record Our First Real Meet Memory' : 'Add a Dream Destination'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
          {places.map(place => (
            <div
              key={place.id}
              className="clay-card-interactive group rounded-3xl overflow-hidden border border-white/10 bg-[#0F0F0F] flex flex-col justify-between"
            >
              {/* Image */}
              <div className="relative h-48 w-full bg-black">
                <img
                  src={place.photos[0]}
                  alt={place.name}
                  onClick={() => openMediaViewer(place.photos, 0, { title: place.name, description: place.notes })}
                  className="h-full w-full object-cover grayscale group-hover:grayscale-0 transition-all duration-500 cursor-pointer"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0F0F0F] via-transparent to-black/30 pointer-events-none" />

                <button
                  onClick={(e) => handleToggleFavorite(e, place.id)}
                  className="absolute top-3 right-3 h-8 w-8 rounded-full bg-black/60 flex items-center justify-center text-white"
                >
                  <Heart className={`h-4 w-4 ${place.isFavorite ? 'fill-white text-white' : 'text-[#AAAAAA]'}`} />
                </button>

                <div className="absolute top-3 left-3">
                  <span className="rounded-full bg-black/60 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-mono text-white border border-white/10">
                    {place.city}, {place.country}
                  </span>
                </div>
              </div>

              {/* Details */}
              <div className="p-5 space-y-3">
                <div>
                  <h3 className="font-serif text-lg text-white font-normal">{place.name}</h3>
                  {place.notes && (
                    <p className="mt-1 text-xs text-[#777777] font-light line-clamp-2 leading-relaxed">
                      {place.notes}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-white/5 flex items-center justify-between text-xs font-mono text-[#666666]">
                  {place.dateVisited ? (
                    <span>Visited {formatDate(place.dateVisited, 'short')}</span>
                  ) : (
                    <span>Wishlist item</span>
                  )}

                  <div className="flex items-center gap-1 text-white">
                    <Star className="h-3 w-3 fill-white" />
                    <span>{place.rating || 5}.0</span>
                  </div>
                </div>
              </div>
            </div>
          ))}

          {tabTrips.map(t => (
            <Link
              key={`trip_card_${t.id}`}
              href={`/trips/${t.id}`}
              className="clay-card-interactive group rounded-3xl overflow-hidden border border-white/10 bg-[#0F0F0F] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-mono text-emerald-300 uppercase">
                    Trip / Plan
                  </span>
                  <span className="text-[10px] font-mono text-[#777777]">{t.startDate}</span>
                </div>
                <h3 className="font-serif text-lg text-white group-hover:underline">{t.title}</h3>
                <p className="text-xs font-mono text-[#888888] flex items-center gap-1">
                  <MapPin className="h-3 w-3 shrink-0" />
                  <span className="truncate">{t.destination}</span>
                </p>
                {t.notes && (
                  <p className="text-xs text-[#777777] font-light line-clamp-2 leading-relaxed">{t.notes}</p>
                )}
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-mono text-white">
                Open Plan <ArrowRight className="h-3 w-3" />
              </span>
            </Link>
          ))}

          {tabBuckets.map(b => (
            <Link
              key={`bucket_card_${b.id}`}
              href="/bucket-list"
              className="clay-card-interactive group rounded-3xl overflow-hidden border border-white/10 bg-[#0F0F0F] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <span className="inline-block rounded-full bg-sky-500/15 border border-sky-500/30 px-2.5 py-0.5 text-[10px] font-mono text-sky-300 uppercase">
                  Bucket List
                </span>
                <h3 className="font-serif text-lg text-white group-hover:underline">{b.title}</h3>
                <p className="text-xs font-mono text-[#888888] flex items-center gap-1">
                  <MapPin className="h-3 w-3 shrink-0" />
                  <span className="truncate">{b.location}</span>
                </p>
                {b.description && (
                  <p className="text-xs text-[#777777] font-light line-clamp-2 leading-relaxed">{b.description}</p>
                )}
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-mono text-white">
                View Bucket List <ArrowRight className="h-3 w-3" />
              </span>
            </Link>
          ))}
        </div>
      )}

      {/* ADD PLACE MODAL */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Add a Destination"
        description="Mark where we walked or where we dream of going next."
      >
        <form onSubmit={handleCreatePlace} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs text-[#AAAAAA]">Location Name</label>
            <input
              type="text"
              required
              value={newName}
              onChange={e => setNewName(e.target.value)}
              placeholder="e.g. Ponte Vecchio Bridge"
              className="clay-input w-full h-10 px-3 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs text-[#AAAAAA]">City</label>
              <input
                type="text"
                required
                value={newCity}
                onChange={e => setNewCity(e.target.value)}
                placeholder="e.g. Florence"
                className="clay-input w-full h-10 px-3 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-[#AAAAAA]">Country</label>
              <input
                type="text"
                value={newCountry}
                onChange={e => setNewCountry(e.target.value)}
                placeholder="e.g. Italy"
                className="clay-input w-full h-10 px-3 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs text-[#AAAAAA]">Category</label>
              <select
                value={newCat}
                onChange={e => setNewCat(e.target.value as 'Been' | 'WantToGo')}
                className="clay-input w-full h-10 px-3 text-xs bg-[#0D0D0D]"
              >
                <option value="Been">Places We&apos;ve Been</option>
                <option value="WantToGo">Places We Want To Go</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-[#AAAAAA]">Date Visited (if applicable)</label>
              <input
                type="date"
                value={newVisitedDate}
                onChange={e => setNewVisitedDate(e.target.value)}
                className="clay-input w-full h-10 px-3 text-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-[#AAAAAA]">Photo URL</label>
            <input
              type="text"
              value={newPhoto}
              onChange={e => setNewPhoto(e.target.value)}
              placeholder="https://images.unsplash.com/..."
              className="clay-input w-full h-10 px-3 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-[#AAAAAA]">Personal Notes &amp; Memories</label>
            <textarea
              value={newNotes}
              onChange={e => setNewNotes(e.target.value)}
              placeholder="What made this place special..."
              rows={3}
              className="clay-input w-full p-3 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsAddModalOpen(false)}
              className="clay-btn clay-btn-secondary px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="clay-btn clay-btn-primary px-5 py-2 text-xs font-medium"
            >
              Save Pin
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
