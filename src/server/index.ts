import { randomUUID } from "node:crypto";
import { IdentityManager } from "../core/identity.js";
import { RoomManager } from "../core/rooms.js";
import { MembershipManager } from "../core/membership.js";
import { KnockManager } from "../core/knocking.js";
import { MessageManager } from "../core/messages.js";
import { createAgoraiMcpServer } from "./mcp.js";
import { buildRestApi } from "./rest.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { ServerConfig } from "../core/types.js";

/**
 * Resolve the caller's identity from the MCP tool-callback `extra` bag.
 *
 * When a request arrives over the Streamable HTTP transport the Fastify
 * handler extracts the Bearer token from the Authorization header and
 * passes it as `authInfo.token`.  The MCP SDK then forwards authInfo to
 * every tool callback via `extra.authInfo`.  We read the token here and
 * resolve it to an identity ID through the IdentityManager session map.
 */
function buildResolveIdentity(identityManager: IdentityManager) {
  return (extra: any): string => {
    const token: string | undefined = extra?.authInfo?.token;
    if (token) {
      const id = identityManager.resolveSession(token);
      if (id) return id;
    }
    return "unknown";
  };
}

export async function startServer(config: ServerConfig, options: { mcp?: boolean; rest?: boolean } = {}) {
  const enableMcp = options.mcp ?? true;
  const enableRest = options.rest ?? true;

  const identityManager = new IdentityManager(config.dataDir);
  const roomManager = new RoomManager(config.dataDir, config);
  const membershipManager = new MembershipManager(config.dataDir, config.membershipTTL);
  const knockManager = new KnockManager(config.dataDir);
  const messageManager = new MessageManager(config.dataDir);

  const resolveIdentity = buildResolveIdentity(identityManager);

  const deps = { identityManager, roomManager, membershipManager, knockManager, messageManager, config, resolveIdentity };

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

  // ---------- MCP over Streamable HTTP ----------
  // Each MCP session gets its own transport + server pair.  The transport
  // is stateful (sessionIdGenerator is set) so the SDK manages session
  // headers automatically.  We keep a map so subsequent requests for the
  // same session can be routed to the right transport.
  const mcpSessions = new Map<string, StreamableHTTPServerTransport>();

  if (enableMcp && restApp) {
    // Mount the /mcp route on the Fastify app.
    // We need the raw Node.js request/response objects because
    // StreamableHTTPServerTransport.handleRequest() speaks Node HTTP.
    // `reply.hijack()` tells Fastify we're managing the response ourselves.
    restApp.all("/mcp", async (req, reply) => {
      // Extract Bearer token for identity resolution
      const authHeader = req.headers.authorization;
      const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : undefined;
      const authInfo = token
        ? { token, clientId: "mcp-client", scopes: [] as string[] }
        : undefined;

      // Attach auth info to the raw Node.js request so the MCP SDK
      // transport can forward it to tool callbacks via extra.authInfo
      const rawReq = req.raw as typeof req.raw & { auth?: typeof authInfo };
      if (authInfo) rawReq.auth = authInfo;

      const sessionId = req.headers["mcp-session-id"] as string | undefined;

      if (sessionId && mcpSessions.has(sessionId)) {
        // Existing session -- forward to its transport
        const transport = mcpSessions.get(sessionId)!;
        reply.hijack();
        await transport.handleRequest(rawReq, reply.raw, req.body as any);
        return;
      }

      if (sessionId && !mcpSessions.has(sessionId)) {
        // Client sent a session ID we don't recognize -- session expired or invalid
        return reply.status(404).send({ error: "Session not found" });
      }

      // No session header -- create a new transport + MCP server pair
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (sid) => {
          mcpSessions.set(sid, transport);
        },
      });

      transport.onclose = () => {
        if (transport.sessionId) {
          mcpSessions.delete(transport.sessionId);
        }
      };

      const { server: mcpServer } = await createAgoraiMcpServer(deps);
      await mcpServer.connect(transport);

      reply.hijack();
      await transport.handleRequest(rawReq, reply.raw, req.body as any);
    });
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
      // Close all active MCP transports
      for (const transport of mcpSessions.values()) {
        await transport.close();
      }
      mcpSessions.clear();
      if (restApp) await restApp.close();
    },
  };
}
