import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { readStoredConfig, updateStoredConfig } from "@web/lib/server/config";
import { decryptJson, DecryptError, encryptJson } from "@web/lib/server/crypto";
import {
  BASE_LOCK_MS,
  clearLockout,
  lockDurationMs,
  MAX_LOCK_MS,
  nextOnFailure,
  readLockout,
  recordFailure,
} from "@web/lib/server/lockout";
import { resetDataDirCache } from "@web/lib/server/paths";
import { hashPasscode, isPasscode, safeEqual, verifyPasscode } from "@web/lib/server/passcode";
import { rateLimit, resetRateLimits } from "@web/lib/server/rate-limit";
import { normalizeSupabaseUrl } from "@web/lib/server/url";
import { beforeEach, describe, expect, it } from "vitest";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "cascade-"));
  process.env.CASCADE_DATA_DIR = dir;
  resetDataDirCache();
});

describe("the saved configuration", () => {
  it("is sealed with the secret, and says so when it is another", () => {
    const sealed = encryptJson({ key: "service" }, "a".repeat(32));
    expect(JSON.stringify(sealed)).not.toContain("service");
    expect(decryptJson(sealed, "a".repeat(32))).toEqual({ key: "service" });
    expect(() => decryptJson(sealed, "b".repeat(32))).toThrow(DecryptError);
  });
});

it("what was the PIN is the passcode, and opens the same server", async () => {
  process.env.APP_SECRET = "s".repeat(32);
  const pinHash = await hashPasscode("246810");
  const before = {
    setupCompletedAt: "2026-12-20T00:00:00Z",
    pinHash,
    pinShape: { kind: "digits", length: 6 },
    pinVersion: 3,
  };
  writeFileSync(path.join(dir, "config.json"), JSON.stringify(encryptJson(before, "s".repeat(32))));
  const now = readStoredConfig();
  expect(now).toMatchObject({
    setupCompletedAt: before.setupCompletedAt,
    passcodeHash: pinHash,
    passcodeShape: before.pinShape,
    passcodeVersion: 3,
    passkeys: [],
  });
  // Written once more, it is under its new names alone.
  updateStoredConfig({ schemaVerified: true });
  expect(Object.keys(readStoredConfig() ?? {}).filter((k) => k.startsWith("pin"))).toEqual([]);
  expect(await verifyPasscode(readStoredConfig()?.passcodeHash ?? "", "246810")).toBe(true);
});

describe("the passcode", () => {
  it("is 6 to 12 digits", () => {
    for (const good of ["246810", "123456789012"]) expect(isPasscode(good)).toBe(true);
    for (const bad of ["12345", "1234567890123", "12345a", "", "１２３４５６"])
      expect(isPasscode(bad)).toBe(false);
  });
  it("is kept only as a hash", async () => {
    const hash = await hashPasscode("246810");
    expect(hash).not.toContain("246810");
    expect(await verifyPasscode(hash, "246810")).toBe(true);
    expect(await verifyPasscode(hash, "246811")).toBe(false);
    expect(await verifyPasscode("not a hash", "246810")).toBe(false);
    expect(safeEqual("abc", "abd")).toBe(false);
  });
  it("locks for longer each time it is wrong, and remembers through a restart", () => {
    expect([1, 4, 5, 6, 7, 40].map(lockDurationMs)).toEqual([
      0,
      0,
      BASE_LOCK_MS,
      BASE_LOCK_MS * 2,
      BASE_LOCK_MS * 4,
      MAX_LOCK_MS,
    ]);
    for (let i = 0; i < 5; i++) recordFailure(1_000_000);
    expect(readLockout()).toMatchObject({ failures: 5, lockedUntil: 1_000_000 + BASE_LOCK_MS });
    clearLockout();
    expect(readLockout().failures).toBe(0);
    // A file that cannot be read is not an open door.
    writeFileSync(path.join(dir, "lockout.json"), "{");
    expect(readLockout().lockedUntil).toBeGreaterThan(Date.now());
    // A quiet day wipes the slate.
    expect(
      nextOnFailure({ failures: 12, lockedUntil: 0, lastFailureAt: 1 }, 1 + 25 * 36e5).failures,
    ).toBe(1);
  });
});

it("nobody may ask more often than the limit", () => {
  resetRateLimits();
  const ask = () => rateLimit("x", 3, 60_000).allowed;
  expect([ask(), ask(), ask(), ask()]).toEqual([true, true, true, false]);
  expect(rateLimit("y", 3, 60_000).allowed).toBe(true);
});

it("a Supabase address is taken however it was pasted", () => {
  for (const said of [
    "https://db.example.com",
    "https://db.example.com/",
    " https://db.example.com/rest/v1/ ",
    "https://db.example.com/auth/v1",
  ])
    expect(normalizeSupabaseUrl(said)).toBe("https://db.example.com");
  for (const bad of ["", "not an address", "ftp://db.example.com"])
    expect(normalizeSupabaseUrl(bad)).toBeNull();
});
