import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const service = readFileSync(join(__dirname, "../../../plugins/callScreen/CallMessagingService.kt"), "utf8").replace(/\r\n/g, "\n");

describe("the phone's call service recognises a call push", () => {
  it("reads the call from Expo's JSON body, not only the top level", () => {
    // Expo sends our data as a JSON string under "body": checking data["type"] alone
    // never matched, so v10 showed no call at all for a data-only push.
    expect(service).toContain('data["body"]?.let { raw ->');
    expect(service).toContain("val json = JSONObject(raw)");
    expect(service).toContain('return if (fields["type"] == "incoming_call") fields else null');
    expect(service).toContain("val call = callData(remoteMessage.data)");
    expect(service).not.toContain('if (data["type"] == "incoming_call") {');
  });
});
