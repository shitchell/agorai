import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { buildRestApi } from "../../src/server/rest.js";
import { IdentityManager } from "../../src/core/identity.js";
import { MessageManager } from "../../src/core/messages.js";
import { RoomManager } from "../../src/core/rooms.js";
import { MembershipManager } from "../../src/core/membership.js";
import { KnockManager } from "../../src/core/knocking.js";
import { defaultConfig } from "../../src/config.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateKeyPairSync, createSign } from "node:crypto";

function makeKeyPair() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    publicKey: publicKey.export({ type: "spki", format: "pem" }) as string,
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }) as string,
  };
}

describe("REST API", () => {
  let dir: string;
  let app: Awaited<ReturnType<typeof buildRestApi>>;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "agorai-test-"));
    const config = { ...defaultConfig, dataDir: dir };
    app = await buildRestApi({
      dataDir: dir,
      identityManager: new IdentityManager(dir),
      messageManager: new MessageManager(dir),
      roomManager: new RoomManager(dir, config),
      membershipManager: new MembershipManager(dir, config.membershipTTL),
      knockManager: new KnockManager(dir),
      config,
    });
  });

  afterEach(async () => {
    await app.close();
    await rm(dir, { recursive: true });
  });

  it("POST /api/register creates an identity", async () => {
    const keys = makeKeyPair();
    const res = await app.inject({
      method: "POST",
      url: "/api/register",
      payload: { displayName: "Alice", publicKey: keys.publicKey },
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.identityId).toBeTruthy();
  });

  it("POST /api/auth/challenge returns a nonce", async () => {
    const keys = makeKeyPair();
    const reg = await app.inject({
      method: "POST",
      url: "/api/register",
      payload: { displayName: "Alice", publicKey: keys.publicKey },
    });
    const { identityId } = JSON.parse(reg.body);

    const res = await app.inject({
      method: "POST",
      url: "/api/auth/challenge",
      payload: { identityId },
    });
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).nonce).toBeTruthy();
  });

  it("POST /api/auth/verify returns session token", async () => {
    const keys = makeKeyPair();
    const reg = await app.inject({
      method: "POST",
      url: "/api/register",
      payload: { displayName: "Alice", publicKey: keys.publicKey },
    });
    const { identityId } = JSON.parse(reg.body);

    const challenge = await app.inject({
      method: "POST",
      url: "/api/auth/challenge",
      payload: { identityId },
    });
    const { nonce } = JSON.parse(challenge.body);

    // NOTE: Ed25519 in Node 22 requires crypto.sign(null, ...) not createSign("SHA256")
    const { sign } = await import("node:crypto");
    const signature = sign(null, Buffer.from(nonce), keys.privateKey).toString("base64");

    const res = await app.inject({
      method: "POST",
      url: "/api/auth/verify",
      payload: { identityId, nonce, signature },
    });
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).sessionToken).toBeTruthy();
  });

  it("GET /api/messages requires auth", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/messages?roomId=room-1",
    });
    expect(res.statusCode).toBe(401);
  });

  it("GET /api/messages returns messages with valid token", async () => {
    const keys = makeKeyPair();
    // Register + auth
    const reg = await app.inject({
      method: "POST",
      url: "/api/register",
      payload: { displayName: "Alice", publicKey: keys.publicKey },
    });
    const { identityId } = JSON.parse(reg.body);
    const challenge = await app.inject({
      method: "POST",
      url: "/api/auth/challenge",
      payload: { identityId },
    });
    const { nonce } = JSON.parse(challenge.body);
    const { sign } = await import("node:crypto");
    const signature = sign(null, Buffer.from(nonce), keys.privateKey).toString("base64");
    const verify = await app.inject({
      method: "POST",
      url: "/api/auth/verify",
      payload: { identityId, nonce, signature },
    });
    const { sessionToken } = JSON.parse(verify.body);

    const res = await app.inject({
      method: "GET",
      url: "/api/messages?roomId=room-1",
      headers: { authorization: `Bearer ${sessionToken}` },
    });
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).messages).toEqual([]);
  });
});
