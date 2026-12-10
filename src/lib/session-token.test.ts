import { describe, expect, it } from "vitest";
import {
  computeSessionToken,
  timingSafeStringEqual,
  verifySessionToken,
} from "./session-token";

describe("session-token", () => {
  it("verifies valid tokens and rejects wrong or tampered tokens", async () => {
    const token = await computeSessionToken("my-passcode", "my-secret");
    expect(token).toMatch(/^[0-9a-f]{64}$/);

    await expect(
      verifySessionToken(token, "my-passcode", "my-secret")
    ).resolves.toBe(true);
    await expect(
      verifySessionToken(token, "wrong-passcode", "my-secret")
    ).resolves.toBe(false);
    await expect(
      verifySessionToken(`${token.slice(0, -1)}0`, "my-passcode", "my-secret")
    ).resolves.toBe(false);
    await expect(
      verifySessionToken(undefined, "my-passcode", "my-secret")
    ).resolves.toBe(false);
  });

  it("performs constant-time string equality accurately", () => {
    expect(timingSafeStringEqual("abc", "abc")).toBe(true);
    expect(timingSafeStringEqual("abc", "abd")).toBe(false);
    expect(timingSafeStringEqual("abc", "abcd")).toBe(false);
  });
});
