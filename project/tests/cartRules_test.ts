import { assertEquals } from "jsr:@std/assert";
import { capCartQuantity, MAX_CART_QUANTITY } from "../src/lib/cartRules.ts";

Deno.test("cart quantity is bounded by available stock", () => {
  assertEquals(capCartQuantity(8, 3), 3);
  assertEquals(capCartQuantity(2, 3), 2);
});

Deno.test("cart quantity rejects unavailable, invalid, and excessive quantities", () => {
  assertEquals(capCartQuantity(1, 0), 0);
  assertEquals(capCartQuantity(Number.NaN, 4), 0);
  assertEquals(capCartQuantity(500, 500), MAX_CART_QUANTITY);
});
