import {
  getDeliveryCoordinates,
  getDistanceKm,
  parseDeliveryCoordinates,
} from "../src/lib/checkoutAddress.ts";

Deno.test("uses coordinates from the selected saved address", () => {
  const coordinates = getDeliveryCoordinates({ latitude: 23.6693, longitude: 86.1511 });
  if (coordinates?.latitude !== 23.6693 || coordinates.longitude !== 86.1511) {
    throw new Error("Valid saved address coordinates should be preserved.");
  }
});

Deno.test("rejects missing, non-finite, and out-of-range delivery coordinates", () => {
  const invalidAddresses = [
    { latitude: null, longitude: null },
    { latitude: 91, longitude: 0 },
    { latitude: 0, longitude: -181 },
    { latitude: Number.NaN, longitude: 0 },
  ];
  for (const address of invalidAddresses) {
    if (getDeliveryCoordinates(address) !== null) {
      throw new Error("Invalid delivery coordinates must not be accepted.");
    }
  }
});

Deno.test("accepts coordinates at valid geographic boundaries", () => {
  const coordinates = getDeliveryCoordinates({ latitude: -90, longitude: 180 });
  if (coordinates?.latitude !== -90 || coordinates.longitude !== 180) {
    throw new Error("Valid geographic boundary coordinates should be accepted.");
  }
});

Deno.test("parses pending coordinates and measures distance for service-area checks", () => {
  const store = { latitude: 23.6537, longitude: 86.1532 };
  const nearby = parseDeliveryCoordinates({ latitude: 23.6693, longitude: 86.1511 });
  if (!nearby || getDistanceKm(store, nearby) <= 0) {
    throw new Error("A valid customer location should produce a positive distance from the store.");
  }
  if (parseDeliveryCoordinates({ latitude: 91, longitude: 0 }) !== null) {
    throw new Error("Out-of-range pending coordinates must be rejected.");
  }
});
