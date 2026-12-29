import directory from "../../../sites/directory.json" with { type: "json" };

export const HOME_IDS = ["home-a", "home-b"] as const;
export type SiteId = keyof typeof directory.sites;
export type HomeId = (typeof HOME_IDS)[number];
export type RegistryId = Exclude<SiteId, HomeId>;
/** Every registry in sites/directory.json. tools/registry-kit adds one. */
export const REGISTRY_IDS = (Object.keys(directory.sites) as SiteId[]).filter((id): id is RegistryId => directory.sites[id].kind === "registry");
export const SITE_IDS: readonly SiteId[] = [...HOME_IDS, ...REGISTRY_IDS];
export type Environment = "local" | "production";

type Entry = { origin: string; public_key: string };
export type Directory = {
  sites: Record<SiteId, { kind: "home" | "registry"; slug: string; name: string }>;
  /** who runs the model that every site pays for online, for visitors without a key of their own. False: a script answers them */
  site_pays: string | false;
  /** the address of the repository, or null as long as nobody else can open it */
  source: string | null;
} & Record<Environment, Record<SiteId, Entry>>;

/** Every address and public key a server may talk to. Nothing else is ever contacted. */
export const DIRECTORY = directory as Directory;

export const isSiteId = (id: string | undefined): id is SiteId => SITE_IDS.includes(id as SiteId);
export const isHomeId = (id: string | undefined): id is HomeId => HOME_IDS.includes(id as HomeId);
export const isRegistryId = (id: string | undefined): id is RegistryId => REGISTRY_IDS.includes(id as RegistryId);
