import directory from "../../../sites/directory.json" with { type: "json" };

export const HOME_IDS = ["home-a", "home-b"] as const;
export const REGISTRY_IDS = ["reg-1", "reg-2", "reg-3", "reg-4", "reg-5", "reg-6"] as const;
export const SITE_IDS = [...HOME_IDS, ...REGISTRY_IDS] as const;
export type HomeId = (typeof HOME_IDS)[number];
export type RegistryId = (typeof REGISTRY_IDS)[number];
export type SiteId = HomeId | RegistryId;
export type Environment = "local" | "production";

type Entry = { origin: string; public_key: string };
export type Directory = {
  sites: Record<SiteId, { kind: "home" | "registry"; slug: string; name: string }>;
  site_pays: Record<Environment, boolean>;
} & Record<Environment, Record<SiteId, Entry>>;

/** Every address and public key a server may talk to. Nothing else is ever contacted. */
export const DIRECTORY = directory as Directory;

export const isSiteId = (id: string | undefined): id is SiteId => SITE_IDS.includes(id as SiteId);
export const isHomeId = (id: string | undefined): id is HomeId => HOME_IDS.includes(id as HomeId);
export const isRegistryId = (id: string | undefined): id is RegistryId => REGISTRY_IDS.includes(id as RegistryId);
