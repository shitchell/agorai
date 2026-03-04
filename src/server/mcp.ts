import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { IdentityManager } from "../core/identity.js";
import type { RoomManager } from "../core/rooms.js";
import type { MembershipManager } from "../core/membership.js";
import type { KnockManager } from "../core/knocking.js";
import type { MessageManager } from "../core/messages.js";
import type { ServerConfig } from "../core/types.js";
import { z } from "zod";

interface McpDeps {
  identityManager: IdentityManager;
  roomManager: RoomManager;
  membershipManager: MembershipManager;
  knockManager: KnockManager;
  messageManager: MessageManager;
  config: ServerConfig;
}

function jsonResult(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
}

export async function createAgoraiMcpServer(deps: McpDeps) {
  const {
    roomManager,
    membershipManager,
    knockManager,
    messageManager,
  } = deps;

  const server = new McpServer({
    name: "agorai",
    version: "0.1.0",
  });

  const toolNames: string[] = [];

  // --- create_room ---
  toolNames.push("create_room");
  server.tool(
    "create_room",
    "Create a new room and auto-join the creator",
    {
      name: z.string().describe("Room name"),
      creatorId: z.string().describe("Identity ID of the creator"),
      visibility: z
        .enum(["public", "hidden"])
        .optional()
        .describe("Room visibility (defaults to server config)"),
      reserved: z
        .boolean()
        .optional()
        .describe("Whether the room is reserved (persistent)"),
    },
    async (args) => {
      const room = await roomManager.create(args.name, args.creatorId, {
        visibility: args.visibility,
        reserved: args.reserved,
      });
      await membershipManager.join(room.id, args.creatorId);
      return jsonResult(room);
    },
  );

  // --- list_rooms ---
  toolNames.push("list_rooms");
  server.tool(
    "list_rooms",
    "List all public rooms",
    async () => {
      const rooms = await roomManager.listPublic();
      return jsonResult(rooms);
    },
  );

  // --- set_room_visibility ---
  toolNames.push("set_room_visibility");
  server.tool(
    "set_room_visibility",
    "Change the visibility of a room",
    {
      roomId: z.string().describe("Room ID"),
      visibility: z.enum(["public", "hidden"]).describe("New visibility"),
    },
    async (args) => {
      await roomManager.setVisibility(args.roomId, args.visibility);
      return jsonResult({ ok: true });
    },
  );

  // --- knock ---
  toolNames.push("knock");
  server.tool(
    "knock",
    "Request to join a room by knocking",
    {
      roomId: z.string().describe("Room ID to knock on"),
      identityId: z.string().describe("Identity ID of the knocker"),
      message: z
        .string()
        .optional()
        .describe("Optional message with the knock request"),
    },
    async (args) => {
      const knock = await knockManager.knock(
        args.roomId,
        args.identityId,
        args.message,
      );
      return jsonResult(knock);
    },
  );

  // --- approve_knock ---
  toolNames.push("approve_knock");
  server.tool(
    "approve_knock",
    "Approve a pending knock request and join the member to the room",
    {
      knockId: z.string().describe("Knock ID to approve"),
    },
    async (args) => {
      const knock = await knockManager.approve(args.knockId);
      await membershipManager.join(knock.roomId, knock.identityId);
      return jsonResult(knock);
    },
  );

  // --- deny_knock ---
  toolNames.push("deny_knock");
  server.tool(
    "deny_knock",
    "Deny a pending knock request",
    {
      knockId: z.string().describe("Knock ID to deny"),
      reason: z
        .string()
        .optional()
        .describe("Optional reason for denial"),
    },
    async (args) => {
      const knock = await knockManager.deny(args.knockId, args.reason);
      return jsonResult(knock);
    },
  );

  // --- list_knocks ---
  toolNames.push("list_knocks");
  server.tool(
    "list_knocks",
    "List pending knock requests for a room",
    {
      roomId: z.string().describe("Room ID"),
    },
    async (args) => {
      const knocks = await knockManager.listPending(args.roomId);
      return jsonResult(knocks);
    },
  );

  // --- leave ---
  toolNames.push("leave");
  server.tool(
    "leave",
    "Leave a room. If the room is empty and not reserved, it will be closed.",
    {
      roomId: z.string().describe("Room ID to leave"),
      identityId: z.string().describe("Identity ID of the member leaving"),
    },
    async (args) => {
      await membershipManager.leave(args.roomId, args.identityId);
      const room = await roomManager.get(args.roomId);
      if (room && !room.reserved) {
        const empty = await membershipManager.isEmpty(args.roomId);
        if (empty) {
          await roomManager.close(args.roomId);
          return jsonResult({ left: true, roomClosed: true });
        }
      }
      return jsonResult({ left: true, roomClosed: false });
    },
  );

  // --- list_members ---
  toolNames.push("list_members");
  server.tool(
    "list_members",
    "List members of a room",
    {
      roomId: z.string().describe("Room ID"),
    },
    async (args) => {
      const members = await membershipManager.listMembers(args.roomId);
      return jsonResult(members);
    },
  );

  // --- send_message ---
  toolNames.push("send_message");
  server.tool(
    "send_message",
    "Send a message to a room",
    {
      roomId: z.string().describe("Room ID"),
      senderId: z.string().describe("Identity ID of the sender"),
      content: z.string().describe("Message content"),
      replyTo: z
        .string()
        .optional()
        .describe("Message ID to reply to"),
      metadata: z
        .record(z.string(), z.unknown())
        .optional()
        .describe("Optional metadata"),
    },
    async (args) => {
      const message = await messageManager.send(
        args.roomId,
        args.senderId,
        args.content,
        {
          replyTo: args.replyTo,
          metadata: args.metadata,
        },
      );
      return jsonResult(message);
    },
  );

  // --- get_messages ---
  toolNames.push("get_messages");
  server.tool(
    "get_messages",
    "Get messages from a room",
    {
      roomId: z.string().describe("Room ID"),
      since: z
        .string()
        .optional()
        .describe("ISO timestamp to get messages since"),
      limit: z
        .number()
        .optional()
        .describe("Maximum number of messages to return"),
    },
    async (args) => {
      const messages = await messageManager.get(args.roomId, {
        since: args.since,
        limit: args.limit,
      });
      return jsonResult(messages);
    },
  );

  return {
    server,
    getToolNames: () => [...toolNames],
  };
}
