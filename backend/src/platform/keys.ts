import { createHash, createHmac, createPrivateKey, createPublicKey, hkdfSync, sign, verify } from "node:crypto";

// Fixed bytes that turn a 32-byte Ed25519 seed into the PKCS#8 form Node reads.
const PKCS8_ED25519 = Buffer.from("302e020100300506032b657004220420", "hex");

/** For this computer and CI only. An online site refuses to start without its own SITE_KEY. */
export const LOCAL_SITE_KEY = (siteId: string): Buffer => createHash("sha256").update(`nof2 local site key ${siteId}`).digest();

/** Everything secret a site owns comes from its one SITE_KEY. */
export const siteKeys = (siteKey: Buffer) => {
  const derive = (use: string) => Buffer.from(hkdfSync("sha256", siteKey, "", use, 32));
  const privateKey = createPrivateKey({ key: Buffer.concat([PKCS8_ED25519, derive("nof2 signing")]), format: "der", type: "pkcs8" });
  const doorKey = derive("nof2 door"), addressKey = derive("nof2 address");
  return {
    publicKey: createPublicKey(privateKey).export({ format: "jwk" }).x as string,
    sign: (text: string): string => sign(null, Buffer.from(text), privateKey).toString("base64url"),
    doorSecret: (doorId: string): string => createHmac("sha256", doorKey).update(doorId).digest("base64url"),
    maskAddress: (address: string): string => createHmac("sha256", addressKey).update(address).digest("base64url").slice(0, 16),
  };
};
export type SiteKeys = ReturnType<typeof siteKeys>;

export const verifyWith = (publicKey: string, text: string, signature: string): boolean => {
  const bytes = Buffer.from(signature, "base64url");
  if (bytes.length !== 64) return false;
  return verify(null, Buffer.from(text), createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: publicKey }, format: "jwk" }), bytes);
};

export const sha256 = (data: string | Uint8Array): Buffer => createHash("sha256").update(data).digest();
