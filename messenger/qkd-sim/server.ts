// Simulated QKD key management entity (KME) pair, speaking a subset of ETSI GS QKD 014.
// Real QKD hardware delivers keys to applications through this interface: the initiating
// application (master SAE) asks its KME for a key and gets {key_ID, key}; the peer (slave SAE)
// asks its own KME for the same key_ID. Here both KMEs live in one process and every key comes
// from a BB84 run over a simulated fiber that can be tapped from the demo controls.
//
//   node qkd-sim/server.ts            (Node 22.18+ / 24, no dependencies)
//
// Demo-only shortcuts: SAEs identify themselves with an X-SAE-ID header instead of mutual TLS,
// and the KME is a trusted node that sees every key. Never expose this outside localhost.
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { defaultFiber, runBB84 } from "../client/src/bb84.ts";

const port = Number(process.env.QKD_PORT || 4100);
const fiber = { ...defaultFiber };
const keys = new Map<
  string,
  { master: string; slave: string; key: string; created: number }
>();
const log: { at: string; event: string }[] = [];
const sae = /^[A-F0-9]{40}$/;

function record(event: string) {
  log.unshift({ at: new Date().toISOString(), event });
  log.length = Math.min(log.length, 50);
  console.log(event);
}
function reply(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(body));
}
async function readJson(req: IncomingMessage) {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 4096) throw new Error("Request too large");
  }
  return text ? JSON.parse(text) : {};
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || "/", "http://localhost");
  const path = url.pathname.replace(/^\/qkd/, "");
  const caller = String(req.headers["x-sae-id"] || "");

  if (path === "/sim/fiber") {
    if (req.method === "POST") {
      const body = await readJson(req);
      for (const field of ["spy", "noise"] as const)
        if (
          typeof body[field] === "number" &&
          body[field] >= 0 &&
          body[field] <= 1
        )
          fiber[field] = body[field];
      record(
        `fiber set: noise ${(fiber.noise * 100).toFixed(1)}%, spy ${(fiber.spy * 100).toFixed(0)}%`,
      );
    }
    return reply(res, 200, { fiber, log: log.slice(0, 10) });
  }

  const match = path.match(
    /^\/api\/v1\/keys\/([A-F0-9]{40})\/(status|enc_keys|dec_keys)$/,
  );
  if (!match) return reply(res, 404, { message: "Not found" });
  const [, other, action] = match;
  if (!sae.test(caller) || caller === other)
    return reply(res, 401, { message: "Unknown SAE" });

  if (action === "status")
    return reply(res, 200, {
      source_KME_ID: "KME-" + caller.slice(0, 8),
      target_KME_ID: "KME-" + other.slice(0, 8),
      master_SAE_ID: caller,
      slave_SAE_ID: other,
      key_size: 256,
      stored_key_count: [...keys.values()].filter((k) => k.slave === other)
        .length,
      max_key_count: 1000,
      max_key_per_request: 1,
    });

  if (req.method !== "POST") return reply(res, 405, { message: "Use POST" });
  const body = await readJson(req);
  if (action === "enc_keys") {
    if ((body.number ?? 1) !== 1 || (body.size ?? 256) !== 256)
      return reply(res, 400, {
        message: "This KME serves one 256-bit key per request",
      });
    const run = await runBB84(fiber);
    if (!run.ok || !run.key) {
      record(
        `BB84 ${caller.slice(0, 8)}->${other.slice(0, 8)}: ${run.reason} (QBER ${(run.qber * 100).toFixed(1)}%)`,
      );
      return reply(res, 503, { message: run.reason, qber: run.qber });
    }
    const id = randomUUID();
    const key = Buffer.from(run.key).toString("base64");
    keys.set(id, { master: caller, slave: other, key, created: Date.now() });
    record(
      `BB84 ${caller.slice(0, 8)}->${other.slice(0, 8)}: key ${id.slice(0, 8)} (QBER ${(run.qber * 100).toFixed(1)}%, ${run.keptBits} bits kept)`,
    );
    return reply(res, 200, { keys: [{ key_ID: id, key }] });
  }
  // dec_keys: the slave SAE collects a key the master already took. Keys are delivered once.
  const id = body.key_IDs?.[0]?.key_ID;
  const entry = typeof id === "string" ? keys.get(id) : undefined;
  if (!entry || entry.slave !== caller || entry.master !== other)
    return reply(res, 404, {
      message: "QKD key not found (expired or already used)",
    });
  keys.delete(id);
  return reply(res, 200, { keys: [{ key_ID: id, key: entry.key }] });
}

// Keys nobody collected expire after an hour.
setInterval(() => {
  for (const [id, entry] of keys)
    if (Date.now() - entry.created > 3600_000) keys.delete(id);
}, 60_000).unref();

createServer((req, res) => {
  handle(req, res).catch((error) =>
    reply(res, 400, { message: (error as Error).message }),
  );
}).listen(port, "127.0.0.1", () =>
  console.log(`Simulated QKD KME on http://127.0.0.1:${port}`),
);
