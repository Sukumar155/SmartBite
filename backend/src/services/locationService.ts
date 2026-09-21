export interface Coordinates {
  latitude: number;
  longitude: number;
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
