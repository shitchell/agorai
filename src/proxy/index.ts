import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

export class ProxyToolHandler {
  constructor(
    private serverUrl: string,
    private sessionToken: string,
  ) {}

  async callRemoteTool(
    toolName: string,
    args: Record<string, unknown>,
  ): Promise<any> {
    const res = await fetch(`${this.serverUrl}/api/tool/${toolName}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.sessionToken}`,
      },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      throw new Error(`Remote tool call failed: ${res.statusText}`);
    }
    const data = (await res.json()) as { result: unknown };
    return data.result;
  }
}

function jsonResult(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
}

export async function startProxy(serverUrl: string, sessionToken: string) {
  const handler = new ProxyToolHandler(serverUrl, sessionToken);

  const server = new McpServer({
    name: "agorai-proxy",
    version: "0.1.0",
  });

  server.tool("create_room", { name: z.string(), visibility: z.enum(["public", "hidden"]).optional(), reserved: z.boolean().optional() }, async (args) => {
    return jsonResult(await handler.callRemoteTool("create_room", args));
  });

  server.tool("list_rooms", async () => {
    return jsonResult(await handler.callRemoteTool("list_rooms", {}));
  });

  server.tool("set_room_visibility", { roomId: z.string(), visibility: z.enum(["public", "hidden"]) }, async (args) => {
    return jsonResult(await handler.callRemoteTool("set_room_visibility", args));
  });

  server.tool("knock", { roomId: z.string(), message: z.string().optional() }, async (args) => {
    return jsonResult(await handler.callRemoteTool("knock", args));
  });

  server.tool("approve_knock", { knockId: z.string() }, async (args) => {
    return jsonResult(await handler.callRemoteTool("approve_knock", args));
  });

  server.tool("deny_knock", { knockId: z.string(), reason: z.string().optional() }, async (args) => {
    return jsonResult(await handler.callRemoteTool("deny_knock", args));
  });

  server.tool("list_knocks", { roomId: z.string() }, async (args) => {
    return jsonResult(await handler.callRemoteTool("list_knocks", args));
  });

  server.tool("leave", { roomId: z.string() }, async (args) => {
    return jsonResult(await handler.callRemoteTool("leave", args));
  });

  server.tool("list_members", { roomId: z.string() }, async (args) => {
    return jsonResult(await handler.callRemoteTool("list_members", args));
  });

  server.tool("send_message", { roomId: z.string(), content: z.string(), replyTo: z.string().optional(), metadata: z.record(z.string(), z.unknown()).optional() }, async (args) => {
    return jsonResult(await handler.callRemoteTool("send_message", args));
  });

  server.tool("get_messages", { roomId: z.string(), since: z.string().optional(), limit: z.number().optional(), block: z.boolean().optional() }, async (args) => {
    return jsonResult(await handler.callRemoteTool("get_messages", args));
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
