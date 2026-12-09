import { localDevRepo } from "./local-dev-repo";
import { neonRepo } from "./neon-repo";
import type { LifeHubRepo } from "./types";

export function getRepo(): LifeHubRepo {
  return process.env.DATABASE_URL ? neonRepo : localDevRepo;
}
