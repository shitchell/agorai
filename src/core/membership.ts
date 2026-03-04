import { readState, writeState } from "../storage/state.js";
import { join } from "node:path";
import type { Membership } from "./types.js";

interface MembershipEntry extends Membership {
  reserved: boolean;
}

interface MembershipStore {
  memberships: MembershipEntry[];
}

export class MembershipManager {
  constructor(
    private dataDir: string,
    private ttl: number,
  ) {}

  private storePath(roomId: string): string {
    return join(this.dataDir, "rooms", roomId, "room.json");
  }

  private async load(roomId: string): Promise<MembershipStore> {
    return readState<MembershipStore>(this.storePath(roomId), { memberships: [] });
  }

  private async save(roomId: string, store: MembershipStore): Promise<void> {
    await writeState(this.storePath(roomId), store);
  }

  async join(roomId: string, identityId: string, options: { reserved?: boolean } = {}): Promise<void> {
    const store = await this.load(roomId);
    const existing = store.memberships.find((m) => m.identityId === identityId);
    if (existing) {
      existing.status = "connected";
      existing.disconnectedAt = undefined;
    } else {
      store.memberships.push({
        identityId,
        roomId,
        status: "connected",
        joinedAt: new Date().toISOString(),
        reserved: options.reserved ?? false,
      });
    }
    await this.save(roomId, store);
  }

  async disconnect(roomId: string, identityId: string): Promise<void> {
    const store = await this.load(roomId);
    const member = store.memberships.find((m) => m.identityId === identityId);
    if (member) {
      member.status = "disconnected";
      member.disconnectedAt = new Date().toISOString();
    }
    await this.save(roomId, store);
  }

  async reconnect(roomId: string, identityId: string): Promise<void> {
    const store = await this.load(roomId);
    const member = store.memberships.find((m) => m.identityId === identityId);
    if (member && member.status === "disconnected") {
      member.status = "connected";
      member.disconnectedAt = undefined;
    }
    await this.save(roomId, store);
  }

  async leave(roomId: string, identityId: string): Promise<void> {
    const store = await this.load(roomId);
    store.memberships = store.memberships.filter((m) => m.identityId !== identityId);
    await this.save(roomId, store);
  }

  async isMember(roomId: string, identityId: string): Promise<boolean> {
    const store = await this.load(roomId);
    return store.memberships.some((m) => m.identityId === identityId);
  }

  async isEmpty(roomId: string): Promise<boolean> {
    const store = await this.load(roomId);
    return store.memberships.length === 0;
  }

  async listMembers(roomId: string): Promise<Membership[]> {
    const store = await this.load(roomId);
    return store.memberships.map(({ reserved, ...m }) => m);
  }

  async expireStale(): Promise<string[]> {
    const { readdir } = await import("node:fs/promises");
    const roomsDir = join(this.dataDir, "rooms");
    let roomIds: string[];
    try {
      roomIds = await readdir(roomsDir);
    } catch {
      return [];
    }
    const emptyRooms: string[] = [];
    for (const roomId of roomIds) {
      const isEmpty = await this.expireStaleInRoom(roomId);
      if (isEmpty) emptyRooms.push(roomId);
    }
    return emptyRooms;
  }

  async expireStaleInRoom(roomId: string): Promise<boolean> {
    const store = await this.load(roomId);
    const now = Date.now();
    store.memberships = store.memberships.filter((m) => {
      if (m.status !== "disconnected") return true;
      if (m.reserved) return true;
      if (!m.disconnectedAt) return true;
      return now - new Date(m.disconnectedAt).getTime() < this.ttl;
    });
    await this.save(roomId, store);
    return store.memberships.length === 0;
  }
}
