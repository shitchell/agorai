import type { Command } from "commander";
import { readState } from "../storage/state.js";
import { join } from "node:path";
import { homedir } from "node:os";
import { authenticate } from "./auth.js";

export function registerMcpCommand(program: Command) {
  program
    .command("mcp")
    .description("Start local MCP stdio proxy (launched by agents)")
    .action(async () => {
      const configDir = join(homedir(), ".config", "agorai");
      const identity = await readState<{ serverUrl: string; identityId: string }>(
        join(configDir, "identity.json"),
      );
      const sessionToken = await authenticate(identity.serverUrl);
      // TODO: uncomment when proxy module exists (Task 13)
      // const { startProxy } = await import("../proxy/index.js");
      // await startProxy(identity.serverUrl, sessionToken);
      console.log(`MCP proxy would connect to ${identity.serverUrl} with token ${sessionToken.slice(0, 8)}...`);
    });
}
