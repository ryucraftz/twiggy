export const CITY_DEFAULT_COORDS: Record<string, { lat: number; lng: number }> = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bangalore: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  pune: { lat: 18.5204, lng: 73.8567 },
};

const EARTH_RADIUS_KM = 6371;
const AVG_CITY_SPEED_KMH = 22;
const DISPATCH_BUFFER_MIN = 5;

export function getCityCoords(city: string): { lat: number; lng: number } {
  return CITY_DEFAULT_COORDS[city.trim().toLowerCase()] ?? { lat: 12.9716, lng: 77.5946 };
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeDeliveryEtaMin(
  prepMinutes: number,
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): number {
  const distKm = haversineKm(fromLat, fromLng, toLat, toLng);
  const travelMin = Math.round((distKm / AVG_CITY_SPEED_KMH) * 60) + DISPATCH_BUFFER_MIN;
  return Math.max(prepMinutes + 5, Math.round(prepMinutes + travelMin));
}
