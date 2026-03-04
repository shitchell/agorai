import type { Command } from "commander";
import { authenticate } from "./auth.js";

export function registerKeysCommand(program: Command) {
  const keys = program.command("keys").description("Manage registered identities (admin)");

  keys
    .command("list")
    .requiredOption("-s, --server <url>", "Server URL")
    .description("List all registered identities")
    .action(async (opts) => {
      const token = await authenticate(opts.server);
      const res = await fetch(`${opts.server}/api/keys`, {
        headers: { authorization: `Bearer ${token}` },
      });
      const { identities } = (await res.json()) as { identities: Array<{ id: string; displayName: string; registeredAt: string }> };
      for (const id of identities) {
        console.log(`${id.id}  ${id.displayName}  (registered ${id.registeredAt})`);
      }
    });

  keys
    .command("revoke")
    .argument("<id>", "Identity ID to revoke")
    .requiredOption("-s, --server <url>", "Server URL")
    .description("Revoke an identity")
    .action(async (id, opts) => {
      const token = await authenticate(opts.server);
      await fetch(`${opts.server}/api/keys/${id}`, {
        method: "DELETE",
        headers: { authorization: `Bearer ${token}` },
      });
      console.log(`Revoked identity ${id}`);
    });
}
