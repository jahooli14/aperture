import { useState, useEffect } from 'react';
import { GoogleMap, LoadScript, Marker, InfoWindow } from '@react-google-maps/api';
import { Plus } from 'lucide-react';
import { usePlaceStore } from '../stores/usePlaceStore';
import { AddPlaceModal } from './AddPlaceModal';
import { EditPlaceModal } from './EditPlaceModal';
import { PlacesList } from './PlacesList';
import type { Database } from '../types/database';

type PlaceWithStats = Database['public']['Views']['places_with_stats']['Row'];

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const DEFAULT_CENTER = { lat: 51.5074, lng: -0.1278 };
const DEFAULT_ZOOM = 12;

const CATEGORY_ICONS: Record<string, string> = {
  pub: '🍺',
  restaurant: '🍽️',
  cafe: '☕',
  park: '🌳',
  beach: '🏖️',
  relative_house: '👨‍👩‍👧',
  nursery: '👶',
  playgroup: '🎨',
  soft_play: '🎪',
  attraction: '🎡',
  landmark: '🏛️',
  other: '📍',
};

// Create SVG marker icons for each category
const createMarkerIcon = (emoji: string, isSelected: boolean) => {
  const size = isSelected ? 40 : 32;
  const svg = `
    <svg width="${size}" height="${size}" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
      <!-- Outer circle -->
      <circle cx="16" cy="16" r="14" fill="${isSelected ? '#B0522B' : '#5E8066'}" stroke="#FAF7F2" stroke-width="2"/>
      <!-- Inner lighter circle -->
      <circle cx="16" cy="16" r="12" fill="${isSelected ? '#DE8154' : '#85A68C'}" opacity="0.3"/>
      <!-- Emoji text - centered both horizontally and vertically -->
      <text x="16" y="18" text-anchor="middle" dominant-baseline="middle" font-size="18">${emoji}</text>
    </svg>
  `.trim();
  return encodeURIComponent(svg);
};

const getMarkerIcon = (category: string | null, isSelected: boolean) => {
  const emoji = CATEGORY_ICONS[category || 'other'] || '📍';
  const iconSvg = createMarkerIcon(emoji, isSelected);

  // Return just the URL if Google Maps isn't loaded yet
  // The actual Size and Point will be created inside the component
  return `data:image/svg+xml,${iconSvg}`;
};

export default function PlacesView() {
  const { placesWithStats, placeVisits, fetchPlacesWithStats, fetchPlaceVisits, loading, error } = usePlaceStore();

  // Helper to get accurate visit count from local placeVisits array
  const getVisitCount = (placeId: string) => {
    return placeVisits.filter((pv) => pv.place_id === placeId).length;
  };
  const [selectedPlace, setSelectedPlace] = useState<PlaceWithStats | null>(null);
  const [mapCenter, setMapCenter] = useState(DEFAULT_CENTER);
  const [mapZoom, setMapZoom] = useState(DEFAULT_ZOOM);
  const [isAddPlaceModalOpen, setIsAddPlaceModalOpen] = useState(false);
  const [editingPlace, setEditingPlace] = useState<PlaceWithStats | null>(null);
  const [viewMode, setViewMode] = useState<'map' | 'list'>('list');

  // Fetch places and visits on mount
  useEffect(() => {
    fetchPlacesWithStats();
    fetchPlaceVisits();
  }, []);

  // Auto-center map on places
  useEffect(() => {
    if (placesWithStats.length > 0 && !selectedPlace) {
      const avgLat = placesWithStats.reduce((sum, p) => sum + Number(p.latitude), 0) / placesWithStats.length;
      const avgLng = placesWithStats.reduce((sum, p) => sum + Number(p.longitude), 0) / placesWithStats.length;

      const newCenter = { lat: avgLat, lng: avgLng };
      const newZoom = placesWithStats.length === 1 ? 15 : 11;

      setMapCenter((prev) =>
        prev.lat === newCenter.lat && prev.lng === newCenter.lng ? prev : newCenter
      );
      setMapZoom(newZoom);
    }
  }, [placesWithStats, selectedPlace]);

  const handleMarkerClick = (place: PlaceWithStats) => {
    setSelectedPlace(place);
  };

  if (!GOOGLE_MAPS_API_KEY) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-8 text-center max-w-md">
          <p className="text-ink-500">Google Maps API Key is required</p>
        </div>
      </div>
    );
  }

  if (loading && placesWithStats.length === 0) {
    return (
      <div className="flex items-center justify-center h-full py-16">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-2 border-primary-600 border-t-transparent mx-auto mb-4"></div>
          <p className="text-ink-500 text-sm">Loading places...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="bg-white rounded-3xl border border-red-200/80 shadow-card p-8 text-center max-w-md">
          <p className="font-serif text-lg font-semibold text-red-700 mb-2">Error</p>
          <p className="text-ink-500 text-sm">{error}</p>
        </div>
      </div>
    );
  }

  if (placesWithStats.length === 0) {
    return (
      <div className="h-full flex flex-col">
        <div className="flex-1 flex items-center justify-center p-6 sm:p-8">
          <div className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-8 sm:p-10 text-center max-w-md w-full">
            <h2 className="font-serif text-2xl font-semibold text-ink-900 mb-2">
              No Places Yet
            </h2>
            <p className="text-ink-500 text-sm sm:text-base mb-6 leading-relaxed">
              Start tracking special places you've visited with your baby!
            </p>
            <button
              type="button"
              onClick={() => setIsAddPlaceModalOpen(true)}
              className="inline-flex items-center gap-2 px-6 py-3 bg-primary-600 hover:bg-primary-700 active:bg-primary-800 text-white font-semibold rounded-xl shadow-warm transition-colors"
            >
              <Plus className="w-5 h-5" />
              Add Your First Place
            </button>
          </div>
        </div>

        <AddPlaceModal
          isOpen={isAddPlaceModalOpen}
          onClose={() => setIsAddPlaceModalOpen(false)}
          onSuccess={() => {
            fetchPlacesWithStats();
            setIsAddPlaceModalOpen(false);
          }}
        />
      </div>
    );
  }

  return (
    <LoadScript googleMapsApiKey={GOOGLE_MAPS_API_KEY}>
      <div className="h-full flex flex-col bg-linen-50 rounded-3xl border border-linen-200/80 shadow-card overflow-hidden">
        {/* Header with view toggle */}
        <div className="bg-white/90 border-b border-linen-200/80 px-5 py-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-serif text-2xl font-semibold text-ink-900 tracking-tight">
              Places
            </h1>
            <p className="text-sm text-ink-500 tabular-nums">
              {placesWithStats.length} place{placesWithStats.length === 1 ? '' : 's'} tracked
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center bg-linen-100 border border-linen-200/80 rounded-xl p-1 gap-1">
              <button
                type="button"
                onClick={() => setViewMode('map')}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
                  viewMode === 'map'
                    ? 'bg-white text-ink-900 shadow-soft'
                    : 'text-ink-500 hover:text-ink-900'
                }`}
              >
                🗺️ Map
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
                  viewMode === 'list'
                    ? 'bg-white text-ink-900 shadow-soft'
                    : 'text-ink-500 hover:text-ink-900'
                }`}
              >
                📋 List
              </button>
            </div>
            <button
              type="button"
              onClick={() => setIsAddPlaceModalOpen(true)}
              className="px-4 py-2 bg-primary-600 hover:bg-primary-700 active:bg-primary-800 text-white text-sm font-semibold rounded-xl shadow-warm transition-colors inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
          </div>
        </div>

        {/* Content area */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {viewMode === 'map' ? (
            // Map view with places list below
            <div className="flex-1 flex flex-col w-full overflow-hidden p-4 sm:p-5 gap-4">
              {/* Map Container - framed */}
              <div
                style={{ height: '400px', width: '100%' }}
                className="shrink-0 rounded-3xl overflow-hidden border border-linen-200 shadow-card bg-linen-100"
              >
                {!GOOGLE_MAPS_API_KEY ? (
                  <div className="h-full flex items-center justify-center bg-linen-100">
                    <div className="text-center">
                      <p className="text-ink-500 text-sm">Google Maps API Key is missing</p>
                    </div>
                  </div>
                ) : (
                  <GoogleMap
                    mapContainerStyle={{ width: '100%', height: '100%' }}
                    center={mapCenter}
                    zoom={mapZoom}
                    onLoad={(map) => {
                      // Ensure the map is properly initialized
                      map.panTo(mapCenter);
                    }}
                    options={{
                      gestureHandling: 'cooperative',
                      zoomControl: true,
                      fullscreenControl: false,
                      mapTypeControl: true,
                      scaleControl: true,
                    }}
                  >
                    {/* Markers for each place */}
                    {typeof window !== 'undefined' &&
                      window.google &&
                      placesWithStats.map((place) => {
                        const isSelected = selectedPlace?.id === place.id;
                        const size = isSelected ? 40 : 32;

                        return (
                          <Marker
                            key={place.id}
                            position={{
                              lat: Number(place.latitude),
                              lng: Number(place.longitude),
                            }}
                            onClick={() => handleMarkerClick(place)}
                            title={place.name}
                            icon={{
                              url: getMarkerIcon(place.category, isSelected),
                              scaledSize: new window.google.maps.Size(size, size),
                              anchor: new window.google.maps.Point(size / 2, size / 2),
                            }}
                          />
                        );
                      })}

                    {/* Info window for selected place */}
                    {selectedPlace && (
                      <InfoWindow
                        position={{
                          lat: Number(selectedPlace.latitude),
                          lng: Number(selectedPlace.longitude),
                        }}
                        onCloseClick={() => setSelectedPlace(null)}
                      >
                        <div className="p-1.5">
                          <h3 className="font-serif font-semibold text-ink-900">
                            {selectedPlace.name}
                          </h3>
                          <p className="text-xs text-ink-500 tabular-nums mt-0.5">
                            {getVisitCount(selectedPlace.id)} visits
                          </p>
                        </div>
                      </InfoWindow>
                    )}
                  </GoogleMap>
                )}
              </div>

              {/* Places table below map - compact summary */}
              <div className="bg-white rounded-2xl border border-linen-200/80 shadow-soft overflow-y-auto max-h-56">
                <div className="divide-y divide-linen-200/70">
                  {placesWithStats.map((place) => {
                    const visitCount = getVisitCount(place.id);
                    return (
                      <button
                        type="button"
                        key={place.id}
                        onClick={() => handleMarkerClick(place)}
                        className={`w-full flex items-center justify-between px-4 py-3 text-left transition-colors ${
                          selectedPlace?.id === place.id
                            ? 'bg-primary-50/70 border-l-4 border-primary-600'
                            : 'hover:bg-linen-50 border-l-4 border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <span className="text-lg flex-shrink-0">
                            {CATEGORY_ICONS[place.category || 'other'] || '📍'}
                          </span>
                          <div className="min-w-0">
                            <p className="font-medium text-ink-900 truncate">{place.name}</p>
                            <p className="text-xs text-ink-500 tabular-nums">
                              {visitCount} {visitCount === 1 ? 'visit' : 'visits'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 ml-2 flex-shrink-0">
                          <div className="text-right tabular-nums">
                            <p className="text-xs font-semibold text-ink-700">
                              {place.photo_count || 0}
                            </p>
                            <p className="text-[11px] text-ink-400">photos</p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            // List view with all details
            <PlacesList onEditPlace={setEditingPlace} />
          )}
        </div>

        {/* Modals */}
        <AddPlaceModal
          isOpen={isAddPlaceModalOpen}
          onClose={() => setIsAddPlaceModalOpen(false)}
          onSuccess={() => {
            fetchPlacesWithStats();
            setIsAddPlaceModalOpen(false);
          }}
        />

        <EditPlaceModal
          isOpen={editingPlace !== null}
          place={editingPlace}
          onClose={() => setEditingPlace(null)}
          onSuccess={() => {
            fetchPlacesWithStats();
            setEditingPlace(null);
          }}
        />
      </div>
    </LoadScript>
  );
}
