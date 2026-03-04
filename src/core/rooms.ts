import { randomUUID } from "node:crypto";
import { readState, writeState } from "../storage/state.js";
import { join } from "node:path";
import { rm } from "node:fs/promises";
import { AgoraiError } from "./types.js";
import type { Room, ServerConfig } from "./types.js";

interface RoomStore {
  rooms: Room[];
}

interface CreateOptions {
  visibility?: "public" | "hidden";
  reserved?: boolean;
}

export class RoomManager {
  constructor(
    private dataDir: string,
    private config: ServerConfig,
  ) {}

  private get storePath(): string {
    return join(this.dataDir, "rooms.json");
  }

  private async load(): Promise<RoomStore> {
    return readState<RoomStore>(this.storePath, { rooms: [] });
  }

  private async save(store: RoomStore): Promise<void> {
    await writeState(this.storePath, store);
  }

  async create(name: string, creatorId: string, options: CreateOptions = {}): Promise<Room> {
    const reserved = options.reserved ?? false;
    const visibility = options.visibility ?? this.config.defaultRoomVisibility;

    if (reserved && !this.config.allowReservedRooms) {
      throw new AgoraiError("RESERVED_ROOMS_DISABLED", "RESERVED_ROOMS_DISABLED");
    }

    const store = await this.load();

    if (reserved && store.rooms.some((r) => r.name === name)) {
      throw new AgoraiError("ROOM_NAME_TAKEN", "ROOM_NAME_TAKEN");
    }

    const room: Room = {
      id: randomUUID(),
      name,
      visibility,
      reserved,
      creatorId,
      createdAt: new Date().toISOString(),
    };

    store.rooms.push(room);
    await this.save(store);
    return room;
  }

  async get(id: string): Promise<Room | null> {
    const store = await this.load();
    return store.rooms.find((r) => r.id === id) ?? null;
  }

  async listPublic(): Promise<Room[]> {
    const store = await this.load();
    return store.rooms.filter((r) => r.visibility === "public");
  }

  async listAll(): Promise<Room[]> {
    const store = await this.load();
    return store.rooms;
  }

  async setVisibility(id: string, visibility: "public" | "hidden"): Promise<void> {
    const store = await this.load();
    const room = store.rooms.find((r) => r.id === id);
    if (!room) throw new Error("Room not found");
    room.visibility = visibility;
    await this.save(store);
  }

  async close(id: string): Promise<void> {
    const store = await this.load();
    store.rooms = store.rooms.filter((r) => r.id !== id);
    await this.save(store);
    try {
      await rm(join(this.dataDir, "rooms", id), { recursive: true });
    } catch {
      // Directory may not exist
    }
  }
}
