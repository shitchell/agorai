import Fastify from "fastify";
import type { IdentityManager } from "../core/identity.js";
import type { MessageManager } from "../core/messages.js";

interface RestApiDeps {
  dataDir: string;
  identityManager: IdentityManager;
  messageManager: MessageManager;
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

  return app;
}
