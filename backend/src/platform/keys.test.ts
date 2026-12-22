import assert from "node:assert/strict";
import { test } from "node:test";
import { DIRECTORY, SITE_IDS } from "./directory.ts";
import { LOCAL_SITE_KEY, siteKeys, verifyWith } from "./keys.ts";

test("one site key gives a signing key, a door key and an address key that differ per site", () => {
  const a = siteKeys(LOCAL_SITE_KEY("home-a")), again = siteKeys(LOCAL_SITE_KEY("home-a")), b = siteKeys(LOCAL_SITE_KEY("reg-4"));
  assert.equal(a.publicKey, again.publicKey);
  assert.notEqual(a.publicKey, b.publicKey);
  assert.equal(Buffer.from(a.publicKey, "base64url").length, 32);
  assert.notDeepEqual(a.doorSecret("x"), a.maskAddress("x"));
});

test("a signature is accepted only for the same text and the same site", () => {
  const a = siteKeys(LOCAL_SITE_KEY("home-a")), b = siteKeys(LOCAL_SITE_KEY("reg-4"));
  const signature = a.sign("hello");
  assert.equal(verifyWith(a.publicKey, "hello", signature), true);
  assert.equal(verifyWith(a.publicKey, "hello!", signature), false);
  assert.equal(verifyWith(b.publicKey, "hello", signature), false);
  assert.equal(verifyWith(a.publicKey, "hello", "not a signature"), false);
  assert.equal(verifyWith(a.publicKey, "hello", ""), false);
});

test("a visitor's address is masked to sixteen characters", () => {
  const { maskAddress } = siteKeys(LOCAL_SITE_KEY("home-a"));
  assert.match(maskAddress("203.0.113.7"), /^[A-Za-z0-9_-]{16}$/);
  assert.equal(maskAddress("203.0.113.7"), maskAddress("203.0.113.7"));
  assert.notEqual(maskAddress("203.0.113.7"), maskAddress("203.0.113.8"));
});

test("the directory lists the public key that belongs to each local site", () => {
  for (const id of SITE_IDS) assert.equal(DIRECTORY.local[id].public_key, siteKeys(LOCAL_SITE_KEY(id)).publicKey, id);
});
