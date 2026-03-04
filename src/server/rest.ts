import Fastify from "fastify";
import { join } from "node:path";
import type { IdentityManager } from "../core/identity.js";
import type { MessageManager } from "../core/messages.js";
import type { RoomManager } from "../core/rooms.js";
import type { MembershipManager } from "../core/membership.js";
import type { KnockManager } from "../core/knocking.js";
import { AgoraiError } from "../core/types.js";
import type { ServerConfig } from "../core/types.js";

interface RestApiDeps {
  dataDir: string;
  identityManager: IdentityManager;
  messageManager: MessageManager;
  roomManager: RoomManager;
  membershipManager: MembershipManager;
  knockManager: KnockManager;
  config: ServerConfig;
}

export async function buildRestApi(deps: RestApiDeps) {
  const app = Fastify();
  const { identityManager, messageManager } = deps;

  // Registration
  app.post("/api/register", async (req, reply) => {
    const { displayName, publicKey } = req.body as {
      displayName: string;
      publicKey: string;
    };
    const identity = await identityManager.register(displayName, publicKey);
    return { identityId: identity.id };
  });

  // Auth challenge
  app.post("/api/auth/challenge", async (req, reply) => {
    const { identityId } = req.body as { identityId: string };
    const challenge = await identityManager.createChallenge(identityId);
    return challenge;
  });

  // Auth verify
  app.post("/api/auth/verify", async (req, reply) => {
    const { identityId, nonce, signature } = req.body as {
      identityId: string;
      nonce: string;
      signature: string;
    };
    const result = await identityManager.verifyChallenge(identityId, nonce, signature);
    if (!result.valid) {
      reply.status(401);
      return { error: "Invalid signature" };
    }
    return { sessionToken: result.sessionToken };
  });

  // Auth middleware helper
  function resolveAuth(req: { headers: { authorization?: string } }): string | null {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) return null;
    const token = header.slice(7);
    return identityManager.resolveSession(token);
  }

  // Messages endpoint (for hooks)
  app.get("/api/messages", async (req, reply) => {
    const identityId = resolveAuth(req);
    if (!identityId) {
      reply.status(401);
      return { error: "Authentication required" };
    }
    const { roomId, since } = req.query as { roomId: string; since?: string };
    const messages = await messageManager.get(roomId, { since });
    return { messages };
  });

  // List all registered identities
  app.get("/api/keys", async (req, reply) => {
    const identityId = resolveAuth(req);
    if (!identityId) {
      reply.status(401);
      return { error: "Authentication required" };
    }
    const identities = await identityManager.list();
    return { identities };
  });

  // Get identity details
  app.get("/api/keys/:id", async (req, reply) => {
    const callerId = resolveAuth(req);
    if (!callerId) {
      reply.status(401);
      return { error: "Authentication required" };
    }
    const { id } = req.params as { id: string };
    const identity = await identityManager.get(id);
    if (!identity) {
      reply.status(404);
      return { error: "Not found" };
    }
    return identity;
  });

  // Revoke an identity
  app.delete("/api/keys/:id", async (req, reply) => {
    const identityId = resolveAuth(req);
    if (!identityId) {
      reply.status(401);
      return { error: "Authentication required" };
    }
    const { id } = req.params as { id: string };
    await identityManager.revoke(id);
    return { ok: true };
  });

  // List ALL rooms including hidden (admin)
  app.get("/api/rooms", async (req, reply) => {
    const identityId = resolveAuth(req);
    if (!identityId) {
      reply.status(401);
      return { error: "Authentication required" };
    }
    const rooms = await deps.roomManager.listAll();
    return { rooms };
  });

  // Close a room
  app.delete("/api/rooms/:id", async (req, reply) => {
    const identityId = resolveAuth(req);
    if (!identityId) {
      reply.status(401);
      return { error: "Authentication required" };
    }
    const { id } = req.params as { id: string };
    await deps.roomManager.close(id);
    return { ok: true };
  });

  // Get messages from all joined rooms (for hook script)
  app.get("/api/messages/all", async (req, reply) => {
    const identityId = resolveAuth(req);
    if (!identityId) {
      reply.status(401);
      return { error: "Authentication required" };
    }
    const { since } = req.query as { since?: string };
    const { readdir } = await import("node:fs/promises");
    const roomsDir = join(deps.dataDir, "rooms");
    let roomIds: string[];
    try {
      roomIds = await readdir(roomsDir);
    } catch {
      return { messages: [] };
    }
    const allMessages: any[] = [];
    for (const roomId of roomIds) {
      if (await deps.membershipManager.isMember(roomId, identityId)) {
        const room = await deps.roomManager.get(roomId);
        const msgs = await messageManager.get(roomId, { since });
        for (const msg of msgs) {
          const sender = await deps.identityManager.get(msg.senderId);
          allMessages.push({
            ...msg,
            roomName: room?.name ?? roomId,
            senderName: sender?.displayName ?? msg.senderId,
          });
        }
      }
    }
    allMessages.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    return { messages: allMessages };
  });

  // Tool proxy endpoint
  app.post("/api/tool/:toolName", async (req, reply) => {
    const identityId = resolveAuth(req);
    if (!identityId) {
      reply.status(401);
      return { error: "Authentication required" };
    }
    const { toolName } = req.params as { toolName: string };
    const args = req.body as Record<string, unknown>;

    try {
      const result = await dispatchTool(toolName, args, identityId, deps);
      return { result };
    } catch (err: unknown) {
      if (err instanceof AgoraiError) {
        reply.status(400);
        return { error: err.code, message: err.message };
      }
      reply.status(500);
      return { error: "INTERNAL_ERROR", message: (err as Error).message };
    }
  });

  return app;
}

async function dispatchTool(
  toolName: string,
  args: Record<string, unknown>,
  identityId: string,
  deps: RestApiDeps,
): Promise<unknown> {
  const { roomManager, membershipManager, knockManager, messageManager } = deps;

  switch (toolName) {
    case "create_room": {
      const room = await roomManager.create(
        args.name as string,
        identityId,
        { visibility: args.visibility as any, reserved: args.reserved as boolean },
      );
      await membershipManager.join(room.id, identityId, { reserved: room.reserved });
      return { roomId: room.id, name: room.name };
    }
    case "list_rooms": {
      const rooms = await roomManager.listPublic();
      return { rooms: rooms.map((r) => ({ roomId: r.id, name: r.name })) };
    }
    case "set_room_visibility":
      await roomManager.setVisibility(args.roomId as string, args.visibility as any);
      return { ok: true };
    case "knock": {
      const knock = await knockManager.knock(args.roomId as string, identityId, args.message as string);
      return { knockId: knock.id };
    }
    case "approve_knock": {
      const knock = await knockManager.approve(args.knockId as string);
      await membershipManager.join(knock.roomId, knock.identityId);
      return { ok: true, identityId: knock.identityId };
    }
    case "deny_knock":
      await knockManager.deny(args.knockId as string, args.reason as string);
      return { ok: true };
    case "list_knocks": {
      if (!(await membershipManager.isMember(args.roomId as string, identityId))) {
        throw new Error("NOT_A_MEMBER");
      }
      const knocks = await knockManager.listPending(args.roomId as string);
      return { knocks };
    }
    case "leave":
      await membershipManager.leave(args.roomId as string, identityId);
      if (await membershipManager.isEmpty(args.roomId as string)) {
        const room = await roomManager.get(args.roomId as string);
        if (room && !room.reserved) await roomManager.close(args.roomId as string);
      }
      return { ok: true };
    case "list_members": {
      if (!(await membershipManager.isMember(args.roomId as string, identityId))) {
        throw new Error("NOT_A_MEMBER");
      }
      const members = await membershipManager.listMembers(args.roomId as string);
      return { members };
    }
    case "send_message": {
      if (!(await membershipManager.isMember(args.roomId as string, identityId))) {
        throw new Error("NOT_A_MEMBER");
      }
      const msg = await messageManager.send(
        args.roomId as string,
        identityId,
        args.content as string,
        { replyTo: args.replyTo as string, metadata: args.metadata as Record<string, unknown> },
      );
      return { messageId: msg.id };
    }
    case "get_messages": {
      if (!(await membershipManager.isMember(args.roomId as string, identityId))) {
        throw new Error("NOT_A_MEMBER");
      }
      const messages = await messageManager.get(args.roomId as string, {
        since: args.since as string,
        limit: args.limit as number,
      });
      return { messages };
    }
    default:
      throw new Error(`Unknown tool: ${toolName}`);
  }
}
