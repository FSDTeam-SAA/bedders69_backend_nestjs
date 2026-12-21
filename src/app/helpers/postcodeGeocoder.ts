/**
 * UK postcode -> coordinates, via the free postcodes.io API (no key needed).
 * Supports full postcodes ("B61 8ES") and outward codes ("B61").
 * Never throws: returns null when the postcode is invalid or the API is down.
 */

export interface GeoPoint {
  type: 'Point';
  coordinates: [number, number]; // [longitude, latitude]
}

const POSTCODES_API = 'https://api.postcodes.io';
const TIMEOUT_MS = 5000;

const FULL_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
const OUTWARD_CODE = /^[A-Z]{1,2}\d[A-Z\d]?$/i;

const cache = new Map<string, GeoPoint | null>();

/** "sw1a1aa" -> "SW1A 1AA"; outward codes ("b61") -> "B61". */
export const normalizePostcode = (value: string): string => {
  const compact = value.trim().toUpperCase().replace(/\s+/g, '');
  return FULL_POSTCODE.test(compact)
    ? `${compact.slice(0, -3)} ${compact.slice(-3)}`
    : compact;
};

/** True when the text looks like a full UK postcode or an outward code. */
export const looksLikeUkPostcode = (value?: string | null): boolean => {
  if (!value) return false;
  const v = value.trim();
  return FULL_POSTCODE.test(v) || OUTWARD_CODE.test(v);
};

const fetchJson = async (url: string): Promise<any> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

export const geocodePostcode = async (
  value?: string | null,
): Promise<GeoPoint | null> => {
  if (!looksLikeUkPostcode(value)) return null;

  const postcode = normalizePostcode(value as string);
  if (cache.has(postcode)) return cache.get(postcode) ?? null;

  const compact = postcode.replace(/\s+/g, '');
  const isFull = FULL_POSTCODE.test(postcode);

  const toPoint = (body: any): GeoPoint | null => {
    const lat = Number(body?.result?.latitude);
    const lng = Number(body?.result?.longitude);
    return Number.isFinite(lat) && Number.isFinite(lng)
      ? { type: 'Point', coordinates: [lng, lat] }
      : null;
  };

  let point = toPoint(
    await fetchJson(
      `${POSTCODES_API}/${isFull ? 'postcodes' : 'outcodes'}/${encodeURIComponent(compact)}`,
    ),
  );

  // Terminated or mistyped full postcode: fall back to its outward code
  // ("B1 1AA" -> "B1") for an approximate location.
  if (!point && isFull) {
    const outward = compact.slice(0, -3);
    point = toPoint(
      await fetchJson(
        `${POSTCODES_API}/outcodes/${encodeURIComponent(outward)}`,
      ),
    );
  }

  // Only cache successful lookups, so a temporary API outage is retried.
  if (point) cache.set(postcode, point);
  return point;
};

export const metersToMiles = (meters: number): number =>
  Math.round((meters / 1609.344) * 10) / 10;
