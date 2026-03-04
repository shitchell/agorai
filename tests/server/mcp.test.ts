import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createAgoraiMcpServer } from "../../src/server/mcp.js";
import { IdentityManager } from "../../src/core/identity.js";
import { RoomManager } from "../../src/core/rooms.js";
import { MembershipManager } from "../../src/core/membership.js";
import { KnockManager } from "../../src/core/knocking.js";
import { MessageManager } from "../../src/core/messages.js";
import { defaultConfig } from "../../src/config.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("MCP Server tools", () => {
  let dir: string;
  let server: Awaited<ReturnType<typeof createAgoraiMcpServer>>;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "agorai-test-"));
    const config = { ...defaultConfig, dataDir: dir };
    server = await createAgoraiMcpServer({
      identityManager: new IdentityManager(dir),
      roomManager: new RoomManager(dir, config),
      membershipManager: new MembershipManager(dir, config.membershipTTL),
      knockManager: new KnockManager(dir),
      messageManager: new MessageManager(dir),
      config,
    });
  });

  afterEach(async () => {
    await rm(dir, { recursive: true });
  });

  it("has all expected tools registered", () => {
    const toolNames = server.getToolNames();
    expect(toolNames).toContain("create_room");
    expect(toolNames).toContain("list_rooms");
    expect(toolNames).toContain("send_message");
    expect(toolNames).toContain("get_messages");
    expect(toolNames).toContain("knock");
    expect(toolNames).toContain("approve_knock");
    expect(toolNames).toContain("deny_knock");
    expect(toolNames).toContain("list_knocks");
    expect(toolNames).toContain("leave");
    expect(toolNames).toContain("list_members");
    expect(toolNames).toContain("set_room_visibility");
  });
});
