import type { Command } from "commander";
import { generateKeyPairSync } from "node:crypto";
import { readState, writeState } from "../storage/state.js";
import { join } from "node:path";
import { homedir } from "node:os";

const CONFIG_DIR = join(homedir(), ".config", "agorai");
const IDENTITY_PATH = join(CONFIG_DIR, "identity.json");

interface LocalIdentity {
  identityId: string;
  displayName: string;
  publicKey: string;
  privateKey: string;
  serverUrl: string;
}

export function registerAuthCommand(program: Command) {
  const auth = program.command("auth").description("Manage authentication");

  auth
    .command("register")
    .description("Register a new identity with the server")
    .requiredOption("-s, --server <url>", "Server URL")
    .requiredOption("-n, --name <name>", "Display name")
    .option("--regenerate", "Regenerate keypair even if one exists")
    .action(async (opts) => {
      let existing: LocalIdentity | null = null;
      try {
        existing = await readState<LocalIdentity>(IDENTITY_PATH);
      } catch {
        // No existing identity
      }

      if (existing && !opts.regenerate) {
        console.log(`Identity already exists: ${existing.displayName} (${existing.identityId})`);
        console.log("Use --regenerate to create a new keypair.");
        return;
      }

      const { publicKey, privateKey } = generateKeyPairSync("ed25519");
      const pubPem = publicKey.export({ type: "spki", format: "pem" }) as string;
      const privPem = privateKey.export({ type: "pkcs8", format: "pem" }) as string;

      const res = await fetch(`${opts.server}/api/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: opts.name, publicKey: pubPem }),
      });

      if (!res.ok) {
        console.error(`Registration failed: ${res.statusText}`);
        process.exit(1);
      }

      const { identityId } = (await res.json()) as { identityId: string };

      await writeState(IDENTITY_PATH, {
        identityId,
        displayName: opts.name,
        publicKey: pubPem,
        privateKey: privPem,
        serverUrl: opts.server,
      });

      console.log(`Registered as ${opts.name} (${identityId})`);
      console.log(`Identity saved to ${IDENTITY_PATH}`);
    });

  auth
    .command("status")
    .description("Show current identity")
    .action(async () => {
      try {
        const identity = await readState<LocalIdentity>(IDENTITY_PATH);
        console.log(`Display name: ${identity.displayName}`);
        console.log(`Identity ID:  ${identity.identityId}`);
        console.log(`Server:       ${identity.serverUrl}`);
      } catch {
        console.log("No identity configured. Run: agorai auth register");
      }
    });
}

// Helper for other commands to authenticate
export async function authenticate(serverUrl: string): Promise<string> {
  const identity = await readState<LocalIdentity>(IDENTITY_PATH);

  const challengeRes = await fetch(`${serverUrl}/api/auth/challenge`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identityId: identity.identityId }),
  });
  const { nonce } = (await challengeRes.json()) as { nonce: string };

  // Ed25519 signing - use crypto.sign(null, ...) for Node 22+
  const { sign } = await import("node:crypto");
  const signature = sign(null, Buffer.from(nonce), identity.privateKey).toString("base64");

  const verifyRes = await fetch(`${serverUrl}/api/auth/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      identityId: identity.identityId,
      nonce,
      signature,
    }),
  });

  if (!verifyRes.ok) throw new Error("Authentication failed");
  const { sessionToken } = (await verifyRes.json()) as { sessionToken: string };

  await writeState(join(CONFIG_DIR, "session.json"), {
    sessionToken,
    serverUrl,
    authenticatedAt: new Date().toISOString(),
  });

  return sessionToken;
}
