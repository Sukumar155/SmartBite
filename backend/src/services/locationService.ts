import { config } from '../config/env.js';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface RouteEstimate {
  distanceKm: number;
  etaMinutes: number;
  source: 'google_maps' | 'haversine';
}

export function hasLiveGoogleMapsKey(): boolean {
  if (process.env.NODE_ENV === 'test' && process.env.ALLOW_TEST_GMAPS_MOCK !== 'true') {
    return false;
  }
  const key = (config.mapsApiKey || '').trim();
  return Boolean(key) && !key.startsWith('mock_') && !key.startsWith('sample');
}

/**
 * Calculates Haversine distance in kilometers between two coordinate pairs
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const d = R * c;
  return Number(d.toFixed(2));
}

/**
 * Checks if customer coordinate is within restaurant's service radius
 */
export function isWithinServiceRadius(
  restaurantLat: number,
  restaurantLon: number,
  customerLat: number,
  customerLon: number,
  radiusKm: number
): boolean {
  const dist = calculateDistanceKm(restaurantLat, restaurantLon, customerLat, customerLon);
  return dist <= radiusKm;
}

/**
 * Estimates total time from placement to delivery in minutes
 */
export function calculateEtaMinutes(distanceKm: number, prepTimeMinutes: number = 20): number {
  // Assume avg city delivery speed: 20 km/h -> 3 min per km + 5 min buffer
  const transitTimeMinutes = Math.ceil(distanceKm * 3) + 5;
  return prepTimeMinutes + transitTimeMinutes;
}

/**
 * Interpolates coordinate position along the path (for realistic live tracking simulation)
 * Progress fraction is from 0.0 (restaurant) to 1.0 (customer)
 */
export function interpolateCoordinates(
  start: Coordinates,
  end: Coordinates,
  progress: number
): Coordinates {
  const clamped = Math.max(0, Math.min(1, progress));
  return {
    latitude: Number((start.latitude + (end.latitude - start.latitude) * clamped).toFixed(6)),
    longitude: Number((start.longitude + (end.longitude - start.longitude) * clamped).toFixed(6)),
  };
}

/**
 * Computes route distance and ETA via Google Maps Distance Matrix when a live
 * GOOGLE_MAPS_API_KEY is configured, falling back to Haversine distance/ETA otherwise.
 */
export async function getRouteDistanceAndEta(
  origin: Coordinates,
  destination: Coordinates,
  prepTimeMinutes: number = 20
): Promise<RouteEstimate> {
  const haversineDistanceKm = calculateDistanceKm(
    origin.latitude,
    origin.longitude,
    destination.latitude,
    destination.longitude
  );
  const haversineEtaMinutes = calculateEtaMinutes(haversineDistanceKm, prepTimeMinutes);

  if (!hasLiveGoogleMapsKey()) {
    return {
      distanceKm: haversineDistanceKm,
      etaMinutes: haversineEtaMinutes,
      source: 'haversine',
    };
  }

  try {
    const url = new URL('https://maps.googleapis.com/maps/api/distancematrix/json');
    url.searchParams.set('origins', `${origin.latitude},${origin.longitude}`);
    url.searchParams.set('destinations', `${destination.latitude},${destination.longitude}`);
    url.searchParams.set('mode', 'driving');
    url.searchParams.set('key', config.mapsApiKey);

    const res = await fetch(url.toString(), {
      method: 'GET',
      signal: AbortSignal.timeout(2500),
    });

    if (!res.ok) {
      return { distanceKm: haversineDistanceKm, etaMinutes: haversineEtaMinutes, source: 'haversine' };
    }

    const data = (await res.json()) as {
      status?: string;
      rows?: Array<{
        elements?: Array<{
          status?: string;
          distance?: { value: number };
          duration?: { value: number };
        }>;
      }>;
    };

    const element = data.rows?.[0]?.elements?.[0];
    if (data.status === 'OK' && element?.status === 'OK' && element.distance && element.duration) {
      const distanceKm = Number((element.distance.value / 1000).toFixed(2));
      const etaMinutes = prepTimeMinutes + Math.ceil(element.duration.value / 60);
      return {
        distanceKm,
        etaMinutes,
        source: 'google_maps',
      };
    }
  } catch {
    // Graceful fallback to Haversine when Maps API is slow or unreachable
  }

  return {
    distanceKm: haversineDistanceKm,
    etaMinutes: haversineEtaMinutes,
    source: 'haversine',
  };
}
