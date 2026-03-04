import type { Command } from "commander";
import { authenticate } from "./auth.js";

export function registerRoomsCommand(program: Command) {
  const rooms = program.command("rooms").description("Manage rooms (admin)");

  rooms
    .command("list")
    .requiredOption("-s, --server <url>", "Server URL")
    .description("List all rooms")
    .action(async (opts) => {
      const token = await authenticate(opts.server);
      const res = await fetch(`${opts.server}/api/rooms`, {
        headers: { authorization: `Bearer ${token}` },
      });
      const { rooms: roomList } = (await res.json()) as { rooms: Array<{ id: string; name: string; visibility: string; reserved: boolean }> };
      for (const room of roomList) {
        const flags = [room.visibility, room.reserved ? "reserved" : ""].filter(Boolean).join(", ");
        console.log(`${room.id}  ${room.name}  (${flags})`);
      }
    });

  rooms
    .command("close")
    .argument("<id>", "Room ID to close")
    .requiredOption("-s, --server <url>", "Server URL")
    .description("Close a room")
    .action(async (id, opts) => {
      const token = await authenticate(opts.server);
      await fetch(`${opts.server}/api/rooms/${id}`, {
        method: "DELETE",
        headers: { authorization: `Bearer ${token}` },
      });
      console.log(`Closed room ${id}`);
    });
}
