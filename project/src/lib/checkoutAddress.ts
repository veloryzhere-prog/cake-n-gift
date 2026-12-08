export type DeliveryCoordinates = {
  latitude: number;
  longitude: number;
};

export const SELECTED_DELIVERY_ADDRESS_KEY = 'tds_selected_delivery_address';
export const PENDING_DELIVERY_COORDINATES_KEY = 'tds_pending_delivery_coordinates';
export const DELIVERY_LOCATION_LABEL_KEY = 'tds_delivery_location_label';
export const DELIVERY_LOCATION_CHANGE_EVENT = 'tds:delivery-location-change';

export function getDeliveryCoordinates(
  address: { latitude?: number | null; longitude?: number | null },
): DeliveryCoordinates | null {
  const { latitude, longitude } = address;
  if (
    typeof latitude !== 'number' ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    typeof longitude !== 'number' ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }
  return { latitude, longitude };
}

export function parseDeliveryCoordinates(value: unknown): DeliveryCoordinates | null {
  if (!value || typeof value !== 'object') return null;
  const coordinates = value as Record<string, unknown>;
  return getDeliveryCoordinates({
    latitude: typeof coordinates.latitude === 'number' ? coordinates.latitude : null,
    longitude: typeof coordinates.longitude === 'number' ? coordinates.longitude : null,
  });
}

export function getPendingDeliveryCoordinates(): DeliveryCoordinates | null {
  try {
    const raw = localStorage.getItem(PENDING_DELIVERY_COORDINATES_KEY);
    return raw ? parseDeliveryCoordinates(JSON.parse(raw)) : null;
  } catch (error) {
    console.error('Could not read the pending delivery coordinates', error);
    try {
      localStorage.removeItem(PENDING_DELIVERY_COORDINATES_KEY);
    } catch (storageError) {
      console.error('Could not clear invalid pending delivery coordinates', storageError);
    }
    return null;
  }
}

export function persistDeliverySelection(selection: {
  label: string;
  addressId?: string;
  coordinates?: DeliveryCoordinates;
}): boolean {
  try {
    if (selection.addressId) {
      localStorage.setItem(SELECTED_DELIVERY_ADDRESS_KEY, selection.addressId);
      localStorage.removeItem(PENDING_DELIVERY_COORDINATES_KEY);
    } else if (selection.coordinates) {
      localStorage.removeItem(SELECTED_DELIVERY_ADDRESS_KEY);
      localStorage.setItem(
        PENDING_DELIVERY_COORDINATES_KEY,
        JSON.stringify(selection.coordinates),
      );
    } else {
      throw new Error('A saved address or delivery coordinate is required.');
    }

    localStorage.setItem(DELIVERY_LOCATION_LABEL_KEY, selection.label);
    window.dispatchEvent(new Event(DELIVERY_LOCATION_CHANGE_EVENT));
    return true;
  } catch (error) {
    console.error('Could not save the selected delivery location', error);
    return false;
  }
}

export function getDistanceKm(
  from: DeliveryCoordinates,
  to: DeliveryCoordinates,
): number {
  const radians = (value: number) => (value * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const latitudeDelta = radians(to.latitude - from.latitude);
  const longitudeDelta = radians(to.longitude - from.longitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}
