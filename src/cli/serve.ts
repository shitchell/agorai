import type { Command } from "commander";
import { startServer } from "../server/index.js";
import { loadConfig } from "../config.js";

export function registerServeCommand(program: Command) {
  program
    .command("serve")
    .description("Start the agorai central server")
    .option("--mcp", "Enable MCP transport", true)
    .option("--no-mcp", "Disable MCP transport")
    .option("--rest", "Enable REST API", true)
    .option("--no-rest", "Disable REST API")
    .option("-p, --port <number>", "Port to listen on")
    .option("-c, --config <path>", "Path to config file")
    .action(async (opts) => {
      const config = await loadConfig(opts.config);
      if (opts.port) config.port = parseInt(opts.port, 10);
      await startServer(config, { mcp: opts.mcp, rest: opts.rest });
    });
}
