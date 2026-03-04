import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { KnockManager } from "../../src/core/knocking.js";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

describe("KnockManager", () => {
  let dir: string;
  let mgr: KnockManager;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "agorai-test-"));
    mgr = new KnockManager(dir);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true });
  });

  it("creates a knock request", async () => {
    const knock = await mgr.knock("room-1", "alice", "Hey, let me in!");
    expect(knock.roomId).toBe("room-1");
    expect(knock.identityId).toBe("alice");
    expect(knock.message).toBe("Hey, let me in!");
    expect(knock.status).toBe("pending");
  });

  it("lists pending knocks for a room", async () => {
    await mgr.knock("room-1", "alice");
    await mgr.knock("room-1", "bob");
    await mgr.knock("room-2", "charlie");
    const knocks = await mgr.listPending("room-1");
    expect(knocks).toHaveLength(2);
  });

  it("approves a knock", async () => {
    const knock = await mgr.knock("room-1", "alice");
    const result = await mgr.approve(knock.id);
    expect(result.status).toBe("approved");
  });

  it("denies a knock with reason", async () => {
    const knock = await mgr.knock("room-1", "alice");
    const result = await mgr.deny(knock.id, "Not authorized");
    expect(result.status).toBe("denied");
    expect(result.deniedReason).toBe("Not authorized");
  });

  it("throws when approving non-existent knock", async () => {
    await expect(mgr.approve("fake-id")).rejects.toThrow();
  });

  it("throws when approving already-resolved knock", async () => {
    const knock = await mgr.knock("room-1", "alice");
    await mgr.approve(knock.id);
    await expect(mgr.approve(knock.id)).rejects.toThrow();
  });
});
