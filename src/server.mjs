import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ConcordiumClient } from "./concordiumClient.mjs";
import { ZkpBadgeVerifier, buildStatementChallenge, createIdentityProofFixture } from "./zkpBadge.mjs";
import { Cis8004Registry } from "./cis8004Registry.mjs";
import { X402SponsoredGateway } from "./x402Gateway.mjs";
import { McpServerHandler } from "./mcpServer.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, "..", "web");

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, X-PAYMENT, X-AGENT-DID",
    "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, X-PAYMENT-RESPONSE",
    ...extraHeaders,
  });
  res.end(JSON.stringify(data, null, 2));
}

export function createApp({ fetchImpl = globalThis.fetch, baseUrl = "http://localhost:8787" } = {}) {
  const concordiumClient = new ConcordiumClient({ fetchImpl });
  const zkpVerifier = new ZkpBadgeVerifier();
  const registry = new Cis8004Registry({ zkpVerifier, baseUrl });
  const x402Gateway = new X402SponsoredGateway({ registry, zkpVerifier, priceMicroCcd: 25000 });
  const mcpHandler = new McpServerHandler({ concordiumClient, zkpVerifier, registry, x402Gateway });

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      const p = url.pathname;

      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, X-PAYMENT, X-AGENT-DID",
          "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, X-PAYMENT-RESPONSE",
        });
        return res.end();
      }

      if (req.method === "GET" && p === "/api/health") {
        return sendJson(res, 200, {
          ok: true,
          service: "veriguard-ccd-agent",
          standard: ["Verified-by-Concordium-ZKP", "CIS-8004", "ERC-8004", "x402-Sponsored", "MCP", "A2A"],
          agentsCount: registry.listAgents().length,
          receiptsCount: x402Gateway.getReceiptHistory().length,
        });
      }

      if (req.method === "GET" && p === "/api/testnet/status") {
        const status = await concordiumClient.getTestnetStatus();
        return sendJson(res, 200, status);
      }

      if (req.method === "GET" && p === "/.well-known/agent.json") {
        return sendJson(res, 200, registry.exportA2AAgentCard());
      }

      if (req.method === "GET" && p === "/api/agents") {
        return sendJson(res, 200, { agents: registry.listAgents(), receipts: x402Gateway.getReceiptHistory() });
      }

      if (req.method === "POST" && p === "/api/zkp/challenge") {
        const body = await readJsonBody(req);
        return sendJson(res, 200, buildStatementChallenge(body.agentDid || "did:ccd:testnet:pending"));
      }

      if (req.method === "POST" && p === "/api/zkp/verify") {
        const body = await readJsonBody(req);
        const proof = body.proof || createIdentityProofFixture(body);
        const verification = zkpVerifier.verify(proof);
        return sendJson(res, verification.valid ? 200 : 400, { verification, proof });
      }

      if (req.method === "POST" && p === "/api/agents/register") {
        const body = await readJsonBody(req);
        const proof =
          body.zkpProof ||
          createIdentityProofFixture({
            agentDid: body.agentDid,
            accountAddress: body.accountAddress,
            ipIdentity: body.ipIdentity ?? 0,
            idDocIssuer: body.idDocIssuer || "Concordium-Testnet-IdP-0",
            jurisdictionCode: body.jurisdictionCode || "VN",
            ageOver18: body.ageOver18 ?? true,
          });
        const reg = registry.registerAgent({ ...body, zkpProof: proof });
        return sendJson(res, reg.ok ? 201 : 403, reg);
      }

      if (req.method === "POST" && p === "/api/agents/revoke") {
        const body = await readJsonBody(req);
        const revoked = registry.revokeAgent(body.agentDid);
        return sendJson(res, revoked ? 200 : 404, { revoked, agentDid: body.agentDid });
      }

      if (req.method === "GET" && p === "/api/protected/market-intel") {
        const rawPayment = req.headers["x-payment"];
        const agentDid = req.headers["x-agent-did"];

        if (!rawPayment) {
          const challenge = x402Gateway.buildPaymentChallenge(p);
          return sendJson(
            res,
            402,
            {
              error: "Payment Required (HTTP 402): Verified-by-Concordium ZKP + x402 Sponsored CCD required.",
              paymentRequired: challenge,
            },
            { "PAYMENT-REQUIRED": Buffer.from(JSON.stringify(challenge)).toString("base64") }
          );
        }

        let parsedPayment;
        try {
          parsedPayment = JSON.parse(String(rawPayment));
        } catch {
          return sendJson(res, 400, { error: "Malformed X-PAYMENT JSON header" });
        }

        const result = x402Gateway.processPaidRequest({
          agentDid: agentDid ? String(agentDid) : "",
          paymentPayload: parsedPayment,
          resource: p,
        });

        if (result.httpStatus !== 200) {
          return sendJson(res, result.httpStatus, { error: result.error, challenge: result.challenge || null });
        }

        return sendJson(
          res,
          200,
          {
            access: "granted",
            receipt: result.receipt,
            agentReputation: result.agent.reputationScore,
            payload: {
              oracleFeed: "Concordium-Verified Institutional Risk & Liquidity Brief",
              timestamp: new Date().toISOString(),
              settlementModel: "x402-sponsored-ccd-testnet",
              verifiedOperatorIdentity: result.agent.zkpBadge.status,
            },
          },
          { "X-PAYMENT-RESPONSE": Buffer.from(JSON.stringify(result.receipt)).toString("base64") }
        );
      }

      if (req.method === "POST" && p === "/mcp") {
        const payload = await readJsonBody(req);
        const rpcResponse = await mcpHandler.handleJsonRpc(payload);
        return sendJson(res, rpcResponse.error ? 400 : 200, rpcResponse);
      }

      if (req.method === "GET" && (p === "/" || p === "/index.html")) {
        const html = fs.readFileSync(path.join(WEB_DIR, "index.html"), "utf8");
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(html);
      }

      return sendJson(res, 404, { error: `Route not found: ${req.method} ${p}` });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  });

  return { server, concordiumClient, zkpVerifier, registry, x402Gateway, mcpHandler };
}

const argvPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const modulePath = fileURLToPath(import.meta.url);
const isMain =
  Boolean(argvPath) &&
  (process.platform === "win32" ? argvPath.toLowerCase() === modulePath.toLowerCase() : argvPath === modulePath);
if (isMain) {
  const port = Number(process.env.PORT || 8787);
  const { server } = createApp({ baseUrl: process.env.BASE_URL || `http://localhost:${port}` });
  server.listen(port, () => {
    console.log(`VeriGuard CCD running on http://localhost:${port}`);
  });
}
