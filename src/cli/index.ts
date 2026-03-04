#!/usr/bin/env node
import { Command } from "commander";
import { registerServeCommand } from "./serve.js";
import { registerAuthCommand } from "./auth.js";
import { registerKeysCommand } from "./keys.js";
import { registerRoomsCommand } from "./rooms.js";
import { registerMcpCommand } from "./mcp.js";
import { registerInstallCommand } from "./install.js";

const program = new Command();

program
  .name("agorai")
  .description("Agent-agnostic collaborative chat via MCP")
  .version("0.1.0");

registerServeCommand(program);
registerAuthCommand(program);
registerKeysCommand(program);
registerRoomsCommand(program);
registerMcpCommand(program);
registerInstallCommand(program);

program.parse();
