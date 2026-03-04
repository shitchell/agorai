import { randomUUID } from "node:crypto";
import { readState, writeState } from "../storage/state.js";
import { join } from "node:path";
import { AgoraiError } from "./types.js";
import type { Knock } from "./types.js";

interface KnockStore {
  knocks: Knock[];
}

export class KnockManager {
  constructor(private dataDir: string) {}

  private storePath(roomId: string): string {
    return join(this.dataDir, "rooms", roomId, "knocks.json");
  }

  private async load(roomId: string): Promise<KnockStore> {
    return readState<KnockStore>(this.storePath(roomId), { knocks: [] });
  }

  private async save(roomId: string, store: KnockStore): Promise<void> {
    await writeState(this.storePath(roomId), store);
  }

  async knock(roomId: string, identityId: string, message?: string): Promise<Knock> {
    const store = await this.load(roomId);
    const knock: Knock = {
      id: randomUUID(),
      roomId,
      identityId,
      message,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    store.knocks.push(knock);
    await this.save(roomId, store);
    return knock;
  }

  async listPending(roomId: string): Promise<Knock[]> {
    const store = await this.load(roomId);
    return store.knocks.filter((k) => k.status === "pending");
  }

  async approve(knockId: string): Promise<Knock> {
    return this.resolve(knockId, "approved");
  }

  async deny(knockId: string, reason?: string): Promise<Knock> {
    return this.resolve(knockId, "denied", reason);
  }

  private async resolve(
    knockId: string,
    status: "approved" | "denied",
    reason?: string,
  ): Promise<Knock> {
    const { readdir } = await import("node:fs/promises");
    const roomsDir = join(this.dataDir, "rooms");
    let roomIds: string[];
    try {
      roomIds = await readdir(roomsDir);
    } catch {
      throw new AgoraiError("KNOCK_NOT_FOUND", "Knock not found");
    }

    for (const roomId of roomIds) {
      const store = await this.load(roomId);
      const knock = store.knocks.find((k) => k.id === knockId);
      if (knock) {
        if (knock.status !== "pending") {
          throw new AgoraiError("KNOCK_ALREADY_RESOLVED", "Knock already resolved");
        }
        knock.status = status;
        if (reason) knock.deniedReason = reason;
        await this.save(roomId, store);
        return knock;
      }
    }
    throw new Error("Knock not found");
  }
}
