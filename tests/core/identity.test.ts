import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { IdentityManager } from "../../src/core/identity.js";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { generateKeyPairSync } from "node:crypto";

function makeKeyPair() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    publicKey: publicKey.export({ type: "spki", format: "pem" }) as string,
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }) as string,
  };
}

describe("IdentityManager", () => {
  let dir: string;
  let mgr: IdentityManager;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "agorai-test-"));
    mgr = new IdentityManager(dir);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true });
  });

  it("registers a new identity", async () => {
    const keys = makeKeyPair();
    const identity = await mgr.register("Alice", keys.publicKey);
    expect(identity.displayName).toBe("Alice");
    expect(identity.publicKey).toBe(keys.publicKey);
    expect(identity.id).toBeTruthy();
  });

  it("retrieves a registered identity", async () => {
    const keys = makeKeyPair();
    const created = await mgr.register("Bob", keys.publicKey);
    const retrieved = await mgr.get(created.id);
    expect(retrieved).toEqual(created);
  });

  it("lists all identities", async () => {
    const k1 = makeKeyPair();
    const k2 = makeKeyPair();
    await mgr.register("Alice", k1.publicKey);
    await mgr.register("Bob", k2.publicKey);
    const all = await mgr.list();
    expect(all).toHaveLength(2);
  });

  it("revokes an identity", async () => {
    const keys = makeKeyPair();
    const identity = await mgr.register("Alice", keys.publicKey);
    await mgr.revoke(identity.id);
    const retrieved = await mgr.get(identity.id);
    expect(retrieved).toBeNull();
  });

  it("throws on duplicate public key", async () => {
    const keys = makeKeyPair();
    await mgr.register("Alice", keys.publicKey);
    await expect(mgr.register("Bob", keys.publicKey)).rejects.toThrow();
  });

  it("creates and verifies a challenge", async () => {
    const keys = makeKeyPair();
    const identity = await mgr.register("Alice", keys.publicKey);
    const challenge = await mgr.createChallenge(identity.id);
    expect(challenge.nonce).toBeTruthy();

    const { sign } = await import("node:crypto");
    const signature = sign(null, Buffer.from(challenge.nonce), keys.privateKey).toString("base64");

    const result = await mgr.verifyChallenge(identity.id, challenge.nonce, signature);
    expect(result.valid).toBe(true);
    expect(result.sessionToken).toBeTruthy();
  });

  it("rejects invalid signature", async () => {
    const keys = makeKeyPair();
    const wrongKeys = makeKeyPair();
    const identity = await mgr.register("Alice", keys.publicKey);
    const challenge = await mgr.createChallenge(identity.id);

    const { sign } = await import("node:crypto");
    const signature = sign(null, Buffer.from(challenge.nonce), wrongKeys.privateKey).toString("base64");

    const result = await mgr.verifyChallenge(identity.id, challenge.nonce, signature);
    expect(result.valid).toBe(false);
  });

  it("validates a session token", async () => {
    const keys = makeKeyPair();
    const identity = await mgr.register("Alice", keys.publicKey);
    const challenge = await mgr.createChallenge(identity.id);

    const { sign } = await import("node:crypto");
    const signature = sign(null, Buffer.from(challenge.nonce), keys.privateKey).toString("base64");

    const { sessionToken } = await mgr.verifyChallenge(identity.id, challenge.nonce, signature);
    const resolved = mgr.resolveSession(sessionToken!);
    expect(resolved).toBe(identity.id);
  });
});
