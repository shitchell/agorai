import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { RoomManager } from "../../src/core/rooms.js";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { ServerConfig } from "../../src/core/types.js";

const config: ServerConfig = {
  port: 3000,
  dataDir: "",
  defaultRoomVisibility: "public",
  allowReservedRooms: true,
  membershipTTL: 86400000,
};

describe("RoomManager", () => {
  let dir: string;
  let mgr: RoomManager;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "agorai-test-"));
    mgr = new RoomManager(dir, { ...config, dataDir: dir });
  });

  afterEach(async () => {
    await rm(dir, { recursive: true });
  });

  it("creates a public room", async () => {
    const room = await mgr.create("general", "creator-1");
    expect(room.name).toBe("general");
    expect(room.visibility).toBe("public");
    expect(room.reserved).toBe(false);
    expect(room.creatorId).toBe("creator-1");
  });

  it("creates a hidden room", async () => {
    const room = await mgr.create("secret", "creator-1", { visibility: "hidden" });
    expect(room.visibility).toBe("hidden");
  });

  it("creates a reserved room", async () => {
    const room = await mgr.create("persistent", "creator-1", { reserved: true });
    expect(room.reserved).toBe(true);
  });

  it("rejects reserved room when disabled", async () => {
    const restrictedMgr = new RoomManager(dir, { ...config, dataDir: dir, allowReservedRooms: false });
    await expect(
      restrictedMgr.create("persistent", "creator-1", { reserved: true }),
    ).rejects.toThrow("RESERVED_ROOMS_DISABLED");
  });

  it("rejects duplicate room name for reserved rooms", async () => {
    await mgr.create("project-x", "creator-1", { reserved: true });
    await expect(
      mgr.create("project-x", "creator-2", { reserved: true }),
    ).rejects.toThrow("ROOM_NAME_TAKEN");
  });

  it("lists only public rooms", async () => {
    await mgr.create("public-room", "c1");
    await mgr.create("hidden-room", "c1", { visibility: "hidden" });
    const rooms = await mgr.listPublic();
    expect(rooms).toHaveLength(1);
    expect(rooms[0].name).toBe("public-room");
  });

  it("gets a room by id", async () => {
    const room = await mgr.create("test", "c1");
    const retrieved = await mgr.get(room.id);
    expect(retrieved).toEqual(room);
  });

  it("sets room visibility", async () => {
    const room = await mgr.create("test", "c1");
    await mgr.setVisibility(room.id, "hidden");
    const updated = await mgr.get(room.id);
    expect(updated!.visibility).toBe("hidden");
  });

  it("closes a room", async () => {
    const room = await mgr.create("test", "c1");
    await mgr.close(room.id);
    const retrieved = await mgr.get(room.id);
    expect(retrieved).toBeNull();
  });
});
