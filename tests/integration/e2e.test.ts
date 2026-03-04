import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { startServer } from "../../src/server/index.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateKeyPairSync, sign } from "node:crypto";
import type { ServerConfig } from "../../src/core/types.js";

function makeKeyPair() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    publicKey: publicKey.export({ type: "spki", format: "pem" }) as string,
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }) as string,
  };
}

async function registerAndAuth(baseUrl: string, name: string, keys: ReturnType<typeof makeKeyPair>) {
  const reg = await fetch(`${baseUrl}/api/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ displayName: name, publicKey: keys.publicKey }),
  });
  const { identityId } = (await reg.json()) as { identityId: string };

  const challenge = await fetch(`${baseUrl}/api/auth/challenge`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identityId }),
  });
  const { nonce } = (await challenge.json()) as { nonce: string };

  // Ed25519 signing for Node 22
  const signature = sign(null, Buffer.from(nonce), keys.privateKey).toString("base64");

  const verify = await fetch(`${baseUrl}/api/auth/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identityId, nonce, signature }),
  });
  const { sessionToken } = (await verify.json()) as { sessionToken: string };

  return { identityId, sessionToken };
}

async function callTool(baseUrl: string, token: string, toolName: string, args: Record<string, unknown> = {}) {
  const res = await fetch(`${baseUrl}/api/tool/${toolName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`Tool call failed: ${res.statusText}`);
  const data = (await res.json()) as { result: unknown };
  return data.result as any;
}

describe("End-to-end flow", () => {
  let dir: string;
  let server: Awaited<ReturnType<typeof startServer>>;
  const PORT = 9876;
  const BASE = `http://localhost:${PORT}`;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "agorai-e2e-"));
    const config: ServerConfig = {
      port: PORT,
      dataDir: dir,
      defaultRoomVisibility: "public",
      allowReservedRooms: true,
      membershipTTL: 86400000,
    };
    server = await startServer(config, { mcp: false, rest: true });
  });

  afterEach(async () => {
    await server.close();
    await rm(dir, { recursive: true });
  });

  it("two agents can register, auth, create room, knock, join, and chat", async () => {
    const aliceKeys = makeKeyPair();
    const bobKeys = makeKeyPair();

    // Both register and authenticate
    const alice = await registerAndAuth(BASE, "Alice", aliceKeys);
    const bob = await registerAndAuth(BASE, "Bob", bobKeys);
    expect(alice.sessionToken).toBeTruthy();
    expect(bob.sessionToken).toBeTruthy();

    // Alice creates a room
    const createResult = await callTool(BASE, alice.sessionToken, "create_room", { name: "project-chat" });
    expect(createResult.roomId).toBeTruthy();
    const roomId = createResult.roomId;

    // Bob knocks on the room
    const knockResult = await callTool(BASE, bob.sessionToken, "knock", { roomId, message: "Hey Alice!" });
    expect(knockResult.knockId).toBeTruthy();

    // Alice lists knocks and approves
    const knocks = await callTool(BASE, alice.sessionToken, "list_knocks", { roomId });
    expect(knocks.knocks).toHaveLength(1);
    await callTool(BASE, alice.sessionToken, "approve_knock", { knockId: knockResult.knockId });

    // Both can see members
    const members = await callTool(BASE, alice.sessionToken, "list_members", { roomId });
    expect(members.members).toHaveLength(2);

    // Alice sends a message
    const sendResult = await callTool(BASE, alice.sessionToken, "send_message", { roomId, content: "Welcome Bob!" });
    expect(sendResult.messageId).toBeTruthy();

    // Bob retrieves messages
    const messages = await callTool(BASE, bob.sessionToken, "get_messages", { roomId });
    expect(messages.messages).toHaveLength(1);
    expect(messages.messages[0].content).toBe("Welcome Bob!");

    // Bob replies with threading
    const replyResult = await callTool(BASE, bob.sessionToken, "send_message", {
      roomId,
      content: "Thanks Alice!",
      replyTo: sendResult.messageId,
    });
    expect(replyResult.messageId).toBeTruthy();

    // Verify thread
    const allMessages = await callTool(BASE, alice.sessionToken, "get_messages", { roomId });
    expect(allMessages.messages).toHaveLength(2);
    expect(allMessages.messages[1].replyTo).toBe(sendResult.messageId);
  });
});
