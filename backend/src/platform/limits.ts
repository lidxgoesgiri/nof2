export type Limit = { max: number; seconds: number };

const MINUTE = 60, HOUR = 3600, DAY = 86400;

// Every number that limits how often something may be called, in one place.
export const LIMITS = {
  /** new worlds, by address */
  newWorlds: { max: 60, seconds: HOUR },
  /** links to another site, by address */
  passes: { max: 60, seconds: HOUR },
  /** sending, retrying and taking back questions, by address */
  askWrites: { max: 30, seconds: HOUR },
  /** reads that make this server call other sites, by address. A page that waits for a registry reads 50 times in ten minutes, and people share addresses */
  askReads: { max: 300, seconds: 10 * MINUTE },
  /** everything else that needs a seat, by address */
  seated: { max: 600, seconds: 10 * MINUTE },
  /** proposals put to one family, by door */
  doorChecks: { max: 60, seconds: 10 * MINUTE },
  /** signed requests, by the site that signed them */
  signed: { max: 600, seconds: MINUTE },
  /** the health check that touches the database, by address */
  deepHealth: { max: 30, seconds: MINUTE },
  /** wrong signatures and wrong door secrets, by address */
  refused: { max: 60, seconds: MINUTE },
  /** calls to the model this site pays for, by address. After that the script answers. A visit takes about 30 at one site */
  paidPerDay: { max: 150, seconds: DAY },
  /** calls that a model or the script answers, by address and for the whole site */
  modelPerHour: { max: 400, seconds: HOUR },
  modelPerDay: { max: 1200, seconds: DAY },
  modelHomePerDay: { max: 3000, seconds: DAY },
  modelRegistryPerDay: { max: 2000, seconds: DAY },
} satisfies Record<string, Limit>;
export type Limits = Record<keyof typeof LIMITS, Limit>;

/** On this computer one person runs every test, so the same limits would stop the work. */
export const LOCAL_LIMITS = Object.fromEntries(Object.entries(LIMITS).map(([name, limit]) => [name, { ...limit, max: limit.max * 100 }])) as Limits;

export const BODY_BYTES = 16 * 1024;
export const MODEL_BODY_BYTES = 128 * 1024;
