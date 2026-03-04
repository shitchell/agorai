import { IdentityManager } from "../core/identity.js";
import { RoomManager } from "../core/rooms.js";
import { MembershipManager } from "../core/membership.js";
import { KnockManager } from "../core/knocking.js";
import { MessageManager } from "../core/messages.js";
import { createAgoraiMcpServer } from "./mcp.js";
import { buildRestApi } from "./rest.js";
import type { ServerConfig } from "../core/types.js";

export async function startServer(config: ServerConfig, options: { mcp?: boolean; rest?: boolean } = {}) {
  const enableMcp = options.mcp ?? true;
  const enableRest = options.rest ?? true;

  const identityManager = new IdentityManager(config.dataDir);
  const roomManager = new RoomManager(config.dataDir, config);
  const membershipManager = new MembershipManager(config.dataDir, config.membershipTTL);
  const knockManager = new KnockManager(config.dataDir);
  const messageManager = new MessageManager(config.dataDir);

  const deps = { identityManager, roomManager, membershipManager, knockManager, messageManager, config };

  let restApp: Awaited<ReturnType<typeof buildRestApi>> | undefined;
  if (enableRest) {
    restApp = await buildRestApi({
      dataDir: config.dataDir,
      identityManager,
      messageManager,
      roomManager,
      membershipManager,
      knockManager,
      config,
    });
  }

  let mcpServer;
  if (enableMcp) {
    mcpServer = await createAgoraiMcpServer(deps);
  }

  if (restApp) {
    await restApp.listen({ port: config.port, host: "0.0.0.0" });
    console.log(`agorai server listening on port ${config.port}`);
    if (enableMcp) console.log(`  MCP: http://0.0.0.0:${config.port}/mcp`);
    if (enableRest) console.log(`  REST: http://0.0.0.0:${config.port}/api`);
  }

  // Start TTL expiry interval
  const ttlInterval = setInterval(async () => {
    const emptyRooms = await membershipManager.expireStale();
    for (const roomId of emptyRooms) {
      const room = await roomManager.get(roomId);
      if (room && !room.reserved) {
        await roomManager.close(roomId);
      }
    }
  }, 60000);

  return {
    close: async () => {
      clearInterval(ttlInterval);
      if (restApp) await restApp.close();
    },
  };
}
