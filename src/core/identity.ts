import { randomUUID, verify, randomBytes } from "node:crypto";
import { readState, writeState } from "../storage/state.js";
import { join } from "node:path";
import { AgoraiError } from "./types.js";
import type { Identity } from "./types.js";

interface IdentityStore {
  identities: Identity[];
}

interface Challenge {
  nonce: string;
  identityId: string;
  expiresAt: string;
}

export class IdentityManager {
  private challenges = new Map<string, Challenge>();
  private sessions = new Map<string, { identityId: string; createdAt: number }>();

  constructor(private dataDir: string) {}

  private get storePath(): string {
    return join(this.dataDir, "identities.json");
  }

  private async load(): Promise<IdentityStore> {
    return readState<IdentityStore>(this.storePath, { identities: [] });
  }

  private async save(store: IdentityStore): Promise<void> {
    await writeState(this.storePath, store);
  }

  async register(displayName: string, publicKey: string): Promise<Identity> {
    const store = await this.load();
    if (store.identities.some((i) => i.publicKey === publicKey)) {
      throw new AgoraiError("PUBLIC_KEY_ALREADY_REGISTERED", "Public key already registered");
    }
    const identity: Identity = {
      id: randomUUID(),
      displayName,
      publicKey,
      registeredAt: new Date().toISOString(),
    };
    store.identities.push(identity);
    await this.save(store);
    return identity;
  }

  async get(id: string): Promise<Identity | null> {
    const store = await this.load();
    return store.identities.find((i) => i.id === id) ?? null;
  }

  async list(): Promise<Identity[]> {
    const store = await this.load();
    return store.identities;
  }

  async revoke(id: string): Promise<void> {
    const store = await this.load();
    store.identities = store.identities.filter((i) => i.id !== id);
    await this.save(store);
    for (const [token, session] of this.sessions) {
      if (session.identityId === id) this.sessions.delete(token);
    }
  }

  async createChallenge(identityId: string): Promise<{ nonce: string }> {
    const identity = await this.get(identityId);
    if (!identity) throw new AgoraiError("IDENTITY_NOT_FOUND", "Identity not found");
    const nonce = randomBytes(32).toString("base64");
    const challenge: Challenge = {
      nonce,
      identityId,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    };
    this.challenges.set(nonce, challenge);
    return { nonce };
  }

  async verifyChallenge(
    identityId: string,
    nonce: string,
    signature: string,
  ): Promise<{ valid: boolean; sessionToken?: string }> {
    const challenge = this.challenges.get(nonce);
    if (!challenge || challenge.identityId !== identityId) {
      return { valid: false };
    }
    if (new Date(challenge.expiresAt) < new Date()) {
      this.challenges.delete(nonce);
      return { valid: false };
    }
    this.challenges.delete(nonce);

    const identity = await this.get(identityId);
    if (!identity) return { valid: false };

    try {
      const valid = verify(null, Buffer.from(nonce), identity.publicKey, Buffer.from(signature, "base64"));
      if (!valid) return { valid: false };

      const sessionToken = randomBytes(32).toString("hex");
      this.sessions.set(sessionToken, { identityId, createdAt: Date.now() });
      return { valid: true, sessionToken };
    } catch {
      return { valid: false };
    }
  }

  resolveSession(token: string): string | null {
    const session = this.sessions.get(token);
    if (!session) return null;
    // 24 hour TTL
    if (Date.now() - session.createdAt > 24 * 60 * 60 * 1000) {
      this.sessions.delete(token);
      return null;
    }
    return session.identityId;
  }
}
