import { assertEquals } from "jsr:@std/assert";
import { isCampaignTitlePublishable } from "../src/lib/campaignTitle.ts";

Deno.test("campaign headlines need four non-space characters", () => {
  assertEquals(isCampaignTitlePublishable("Sale"), true);
  assertEquals(isCampaignTitlePublishable("  Sale  "), true);
  assertEquals(isCampaignTitlePublishable("dfb"), false);
  assertEquals(isCampaignTitlePublishable("    "), false);
  assertEquals(isCampaignTitlePublishable(null), false);
});
