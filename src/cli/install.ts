import type { Command } from "commander";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";

interface AgentAdapter {
  name: string;
  configDir: string;
  configFile: string;
  detect: () => boolean;
  install: (agoraiPath: string) => Promise<void>;
}

function getAdapters(): AgentAdapter[] {
  const home = homedir();

  return [
    {
      name: "claude-code",
      configDir: join(home, ".claude"),
      configFile: join(home, ".claude", "settings.json"),
      detect: () => existsSync(join(home, ".claude")),
      install: async (agoraiPath) => {
        await installJsonMcpConfig(
          join(home, ".claude", "settings.json"),
          "mcpServers",
          agoraiPath,
          "claude-code",
        );
      },
    },
    {
      name: "gemini-cli",
      configDir: join(home, ".gemini"),
      configFile: join(home, ".gemini", "settings.json"),
      detect: () => existsSync(join(home, ".gemini")),
      install: async (agoraiPath) => {
        await installJsonMcpConfig(
          join(home, ".gemini", "settings.json"),
          "mcpServers",
          agoraiPath,
          "gemini-cli",
        );
      },
    },
    {
      name: "codex-cli",
      configDir: join(home, ".codex"),
      configFile: join(home, ".codex", "config.toml"),
      detect: () => existsSync(join(home, ".codex")),
      install: async (agoraiPath) => {
        const configPath = join(home, ".codex", "config.toml");
        let content = "";
        try {
          content = await readFile(configPath, "utf-8");
        } catch {
          // New file
        }
        if (content.includes("[mcp_servers.agorai]")) {
          console.log("  agorai already configured in Codex CLI");
          return;
        }
        content += `\n[mcp_servers.agorai]\ncommand = "${agoraiPath}"\nargs = ["mcp"]\n`;
        await writeFile(configPath, content, "utf-8");
      },
    },
  ];
}

async function installJsonMcpConfig(
  configPath: string,
  mcpKey: string,
  agoraiPath: string,
  agentName: string,
): Promise<void> {
  let config: Record<string, any> = {};
  try {
    config = JSON.parse(await readFile(configPath, "utf-8"));
  } catch {
    // New file
  }

  if (!config[mcpKey]) config[mcpKey] = {};

  if (config[mcpKey].agorai) {
    console.log(`  agorai already configured in ${agentName}`);
    return;
  }

  config[mcpKey].agorai = {
    command: agoraiPath,
    args: ["mcp"],
  };

  await writeFile(configPath, JSON.stringify(config, null, 2) + "\n", "utf-8");
}

export function registerInstallCommand(program: Command) {
  program
    .command("install")
    .description("Install agorai hooks and MCP config for detected agents")
    .option("--agent <name>", "Install for a specific agent only")
    .option("--all", "Install for all detected agents")
    .action(async (opts) => {
      const agoraiPath = process.argv[1];
      const adapters = getAdapters();
      const detected = adapters.filter((a) => a.detect());

      if (detected.length === 0) {
        console.log("No supported agents detected.");
        return;
      }

      console.log(`Detected agents: ${detected.map((a) => a.name).join(", ")}`);

      let toInstall: AgentAdapter[];
      if (opts.agent) {
        toInstall = detected.filter((a) => a.name === opts.agent);
        if (toInstall.length === 0) {
          console.error(`Agent '${opts.agent}' not detected. Detected: ${detected.map((a) => a.name).join(", ")}`);
          process.exit(1);
        }
      } else if (opts.all) {
        toInstall = detected;
      } else {
        console.log("\nTo install for a specific agent: agorai install --agent <name>");
        console.log("To install for all detected agents: agorai install --all");
        return;
      }

      for (const adapter of toInstall) {
        console.log(`\nInstalling for ${adapter.name}...`);
        await adapter.install(agoraiPath);
        console.log(`  Done.`);
      }
    });
}
