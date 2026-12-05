import { buildCcdExplorerUrl } from "./concordiumClient.mjs";

const TOOL_DEFINITIONS = [
  {
    name: "verify_concordium_zkp_badge",
    description: "Verify a Verified-by-Concordium zero-knowledge identity statement without exposing PII.",
    inputSchema: {
      type: "object",
      required: ["proof"],
      properties: {
        proof: { type: "object", description: "Concordium ZKP statement proof commitment object" },
      },
    },
  },
  {
    name: "resolve_cis8004_agent_card",
    description: "Resolve a CIS-8004 / ERC-8004 agent card, card integrity hash, and reputation score by did:ccd.",
    inputSchema: {
      type: "object",
      required: ["agentDid"],
      properties: {
        agentDid: { type: "string", description: "Concordium DID (did:ccd:testnet:...)" },
      },
    },
  },
  {
    name: "execute_x402_sponsored_payment",
    description: "Settle a fee-sponsored x402 testnet micropayment gated by Verified-by-Concordium badge and spend caps.",
    inputSchema: {
      type: "object",
      required: ["agentDid", "amountMicroCcd", "nonce"],
      properties: {
        agentDid: { type: "string" },
        amountMicroCcd: { type: "number" },
        nonce: { type: "string" },
        txHash: { type: "string" },
      },
    },
  },
  {
    name: "inspect_concordium_testnet_status",
    description: "Fetch live Concordium Testnet Identity Providers, cryptographic parameters, and explorer links.",
    inputSchema: { type: "object", properties: {} },
  },
];

export class McpServerHandler {
  constructor({ concordiumClient, zkpVerifier, registry, x402Gateway } = {}) {
    this.concordiumClient = concordiumClient;
    this.zkpVerifier = zkpVerifier;
    this.registry = registry;
    this.x402Gateway = x402Gateway;
  }

  async handleJsonRpc(payload) {
    if (!payload || typeof payload !== "object" || payload.jsonrpc !== "2.0" || !payload.method) {
      return {
        jsonrpc: "2.0",
        id: payload?.id ?? null,
        error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" },
      };
    }

    const { id = null, method, params = {} } = payload;

    if (method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2025-03-26",
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "veriguard-ccd-mcp", version: "1.0.0" },
        },
      };
    }

    if (method === "notifications/initialized") {
      return { jsonrpc: "2.0", id, result: { ok: true } };
    }

    if (method === "tools/list") {
      return { jsonrpc: "2.0", id, result: { tools: TOOL_DEFINITIONS } };
    }

    if (method === "tools/call") {
      const toolName = params?.name;
      const args = params?.arguments || {};
      let output;

      if (toolName === "verify_concordium_zkp_badge") {
        output = this.zkpVerifier.verify(args.proof);
      } else if (toolName === "resolve_cis8004_agent_card") {
        const agent = this.registry.getAgent(args.agentDid);
        const integrity = this.registry.verifyCardIntegrity(args.agentDid);
        const erc8004 = this.registry.exportErc8004Metadata(args.agentDid);
        output = { found: Boolean(agent), agent, integrity, erc8004 };
      } else if (toolName === "execute_x402_sponsored_payment") {
        output = this.x402Gateway.processPaidRequest({
          agentDid: args.agentDid,
          paymentPayload: {
            nonce: args.nonce,
            amountMicroCcd: args.amountMicroCcd,
            sponsoredFee: true,
            txHash: args.txHash,
          },
          resource: "mcp://tools/execute_x402_sponsored_payment",
        });
      } else if (toolName === "inspect_concordium_testnet_status") {
        const status = await this.concordiumClient.getTestnetStatus();
        output = {
          ...status,
          sampleExplorerFormat: buildCcdExplorerUrl("0".repeat(64), "testnet"),
        };
      } else {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Unknown MCP tool: ${toolName}` },
        };
      }

      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
          structuredContent: output,
        },
      };
    }

    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  }
}
