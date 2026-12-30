import { createHash } from "node:crypto";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import type { FilesExtra } from "../../../../plugins/files/src/shared/extras";

function header(name: string, size: number, type = "0"): Buffer {
  const block = Buffer.alloc(512);
  block.write(name, 0);
  block.write("0000644\0", 100);
  block.write(`${size.toString(8).padStart(11, "0")}\0`, 124);
  block.write(type, 156);
  block.write("ustar\0", 257);
  return block;
}

/** A `.tgz` with regular files and symbolic links. */
export function archive(files: Record<string, string>, links: string[] = []): Buffer {
  const parts: Buffer[] = [];
  for (const [name, content] of Object.entries(files)) {
    const body = Buffer.from(content);
    parts.push(header(name, body.length), body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  for (const name of links) parts.push(header(name, 0, "2"));
  parts.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(parts));
}

export const integrityOf = (bytes: Buffer): string =>
  `sha512-${createHash("sha512").update(bytes).digest("base64")}`;

/** A local archive host; `routes` answers by path. */
export async function archiveHost(
  routes: Record<string, (response: ServerResponse) => void>
): Promise<{ url: string; close(): Promise<void> }> {
  const server = createServer((request, response) => {
    const route = routes[request.url ?? ""];
    if (route) route(response);
    else response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

/** One extra of one archive whose listed file is `dist/a.js`. */
export function testExtra(url: string, bytes: Buffer, id = "pdf"): FilesExtra {
  return {
    id: id as FilesExtra["id"],
    version: "1",
    bytes: bytes.length,
    host: "127.0.0.1",
    licence: "MIT",
    packages: [
      {
        name: "pkg",
        version: "1.0.0",
        url,
        integrity: integrityOf(bytes),
        files: [{ name: "a.js", path: "dist/a.js" }],
      },
    ],
  };
}
