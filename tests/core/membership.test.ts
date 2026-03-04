import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { MembershipManager } from "../../src/core/membership.js";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

describe("MembershipManager", () => {
  let dir: string;
  let mgr: MembershipManager;
  const TTL = 5000; // 5 seconds for testing

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "agorai-test-"));
    mgr = new MembershipManager(dir, TTL);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true });
  });

  it("adds a member to a room", async () => {
    await mgr.join("room-1", "alice");
    const members = await mgr.listMembers("room-1");
    expect(members).toHaveLength(1);
    expect(members[0].identityId).toBe("alice");
    expect(members[0].status).toBe("connected");
  });

  it("marks a member as disconnected", async () => {
    await mgr.join("room-1", "alice");
    await mgr.disconnect("room-1", "alice");
    const members = await mgr.listMembers("room-1");
    expect(members[0].status).toBe("disconnected");
  });

  it("reconnects a disconnected member", async () => {
    await mgr.join("room-1", "alice");
    await mgr.disconnect("room-1", "alice");
    await mgr.reconnect("room-1", "alice");
    const members = await mgr.listMembers("room-1");
    expect(members[0].status).toBe("connected");
  });

  it("removes membership on explicit leave", async () => {
    await mgr.join("room-1", "alice");
    await mgr.leave("room-1", "alice");
    const members = await mgr.listMembers("room-1");
    expect(members).toHaveLength(0);
  });

  it("reports room as empty after last member leaves", async () => {
    await mgr.join("room-1", "alice");
    await mgr.leave("room-1", "alice");
    expect(await mgr.isEmpty("room-1")).toBe(true);
  });

  it("does not require re-knock on reconnect within TTL", async () => {
    await mgr.join("room-1", "alice");
    await mgr.disconnect("room-1", "alice");
    const isMember = await mgr.isMember("room-1", "alice");
    expect(isMember).toBe(true);
  });

  it("expires membership after TTL", async () => {
    vi.useFakeTimers();
    await mgr.join("room-1", "alice");
    await mgr.disconnect("room-1", "alice");
    vi.advanceTimersByTime(TTL + 1000);
    await mgr.expireStale();
    const members = await mgr.listMembers("room-1");
    expect(members).toHaveLength(0);
    vi.useRealTimers();
  });

  it("does not expire connected members", async () => {
    vi.useFakeTimers();
    await mgr.join("room-1", "alice");
    vi.advanceTimersByTime(TTL + 1000);
    await mgr.expireStale();
    const members = await mgr.listMembers("room-1");
    expect(members).toHaveLength(1);
    vi.useRealTimers();
  });

  it("skips TTL expiry for reserved room members", async () => {
    vi.useFakeTimers();
    await mgr.join("room-1", "alice", { reserved: true });
    await mgr.disconnect("room-1", "alice");
    vi.advanceTimersByTime(TTL + 1000);
    await mgr.expireStale();
    const members = await mgr.listMembers("room-1");
    expect(members).toHaveLength(1);
    vi.useRealTimers();
  });
});
