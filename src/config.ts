import { readState } from "./storage/state.js";
import type { ServerConfig } from "./core/types.js";

const DEFAULTS: ServerConfig = {
  port: 3000,
  dataDir: "./data",
  defaultRoomVisibility: "public",
  allowReservedRooms: true,
  membershipTTL: 24 * 60 * 60 * 1000, // 24 hours
};

export async function loadConfig(configPath?: string): Promise<ServerConfig> {
  if (!configPath) return DEFAULTS;
  try {
    const overrides = await readState<Partial<ServerConfig>>(configPath);
    return { ...DEFAULTS, ...overrides };
  } catch {
    return DEFAULTS;
  }
}

export { DEFAULTS as defaultConfig };
