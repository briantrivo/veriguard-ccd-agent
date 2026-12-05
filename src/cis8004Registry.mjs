import crypto from "node:crypto";
import { createIdentityProofFixture } from "./zkpBadge.mjs";

export const DEFAULT_SEED_ACCOUNT = "4AuT5RRm6FR76k2fW1J2c8Z9Y4kPqM7nB3rVxL2sT8wQpZ9xN1";

export function hashAgentCard(cardBody) {
  return crypto.createHash("sha256").update(JSON.stringify(cardBody)).digest("hex");
}

export class Cis8004Registry {
  constructor({ zkpVerifier, baseUrl = "https://veriguard-ccd.example" } = {}) {
    this.zkpVerifier = zkpVerifier;
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.agents = new Map();
    this.nextNumericId = 1;
    this.#seedDefaultAgent();
  }

  #seedDefaultAgent() {
    const accountAddress = DEFAULT_SEED_ACCOUNT;
    const agentDid = `did:ccd:testnet:${accountAddress}`;
    const zkpProof = createIdentityProofFixture({
      agentDid,
      accountAddress,
      ipIdentity: 0,
      idDocIssuer: "Concordium-Testnet-IdP-0",
      jurisdictionCode: "VN",
    });
    this.registerAgent({
      name: "OhanaSentinel-CCD",
      description: "Verified multi-chain accountability sentinel with Concordium ZKP + x402 sponsored settlement.",
      agentDid,
      accountAddress,
      capabilities: ["market-intel", "x402-settlement", "zkp-attestation", "mcp-tools"],
      x402Pricing: { asset: "CCD", network: "concordium:testnet", priceMicroCcd: 25000, sponsoredFee: true },
      spendPolicy: { maxPerTxMicroCcd: 500000, dailyCapMicroCcd: 2000000 },
      zkpProof,
    });
  }

  registerAgent(input) {
    const zkpCheck = this.zkpVerifier.verify(input.zkpProof);
    if (!zkpCheck.valid) {
      return { ok: false, error: `ZKP verification failed: ${zkpCheck.reasons.join("; ")}`, details: zkpCheck };
    }

    const numericId = this.nextNumericId++;
    const agentId = `cis8004:testnet:${numericId}`;
    const core = {
      standard: "CIS-8004/ERC-8004-Bridge",
      agentId,
      numericId,
      erc8004Handle: `eip155:1:erc8004/${numericId}`,
      name: String(input.name || `Agent-${numericId}`),
      description: String(input.description || "Concordium-verified autonomous agent"),
      agentDid: input.agentDid,
      accountAddress: input.accountAddress,
      zkpBadge: {
        status: zkpCheck.badge,
        ipIdentity: zkpCheck.ipIdentity,
        idDocIssuer: zkpCheck.idDocIssuer,
        proofCommitment: input.zkpProof.proofCommitment,
        verifiedAt: zkpCheck.verifiedAt,
        piiDisclosed: false,
      },
      capabilities: Array.isArray(input.capabilities) ? input.capabilities : ["x402-settlement"],
      x402Pricing: input.x402Pricing || {
        asset: "CCD",
        network: "concordium:testnet",
        priceMicroCcd: 25000,
        sponsoredFee: true,
      },
      spendPolicy: {
        maxPerTxMicroCcd: Number(input.spendPolicy?.maxPerTxMicroCcd ?? 500000),
        dailyCapMicroCcd: Number(input.spendPolicy?.dailyCapMicroCcd ?? 2000000),
      },
      createdAt: new Date().toISOString(),
    };

    const record = {
      ...core,
      cardHash: hashAgentCard(core),
      status: "active",
      reputationScore: 100,
      settledPayments: 0,
      totalSpentMicroCcd: 0,
      zkpProof: input.zkpProof,
    };

    this.agents.set(input.agentDid, record);
    return { ok: true, agent: this.#sanitize(record) };
  }

  #sanitize(record) {
    const { zkpProof: _omitted, ...pub } = record;
    return pub;
  }

  getAgent(agentDid) {
    const rec = this.agents.get(agentDid);
    return rec ? this.#sanitize(rec) : null;
  }

  getRawRecord(agentDid) {
    return this.agents.get(agentDid) || null;
  }

  listAgents() {
    return [...this.agents.values()].map((r) => this.#sanitize(r));
  }

  verifyCardIntegrity(agentDid) {
    const rec = this.agents.get(agentDid);
    if (!rec) return { valid: false, reason: "Agent not registered" };
    const {
      cardHash,
      status,
      reputationScore,
      settledPayments,
      totalSpentMicroCcd,
      zkpProof,
      ...core
    } = rec;
    const recomputed = hashAgentCard(core);
    return {
      valid: recomputed === cardHash,
      agentId: rec.agentId,
      cardHash,
      recomputed,
      status,
    };
  }

  recordSettledPayment(agentDid, amountMicroCcd) {
    const rec = this.agents.get(agentDid);
    if (!rec) return null;
    rec.settledPayments += 1;
    rec.totalSpentMicroCcd += amountMicroCcd;
    rec.reputationScore = Math.min(1000, rec.reputationScore + 5);
    return this.#sanitize(rec);
  }

  revokeAgent(agentDid) {
    const rec = this.agents.get(agentDid);
    if (!rec) return false;
    rec.status = "revoked";
    this.zkpVerifier.revokeIdentity(agentDid);
    return true;
  }

  exportErc8004Metadata(agentDid) {
    const rec = this.getAgent(agentDid);
    if (!rec) return null;
    return {
      type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
      name: rec.name,
      description: rec.description,
      image: `${this.baseUrl}/badge/verified-by-concordium.svg`,
      endpoints: [
        { name: "MCP", endpoint: `${this.baseUrl}/mcp`, version: "2025-03-26" },
        { name: "A2A", endpoint: `${this.baseUrl}/.well-known/agent.json`, version: "0.3.0" },
        { name: "x402", endpoint: `${this.baseUrl}/api/protected/market-intel`, network: "concordium:testnet" },
      ],
      registrations: [
        { agentId: rec.numericId, agentRegistry: rec.erc8004Handle },
        { agentId: rec.agentId, concordiumDid: rec.agentDid },
      ],
      trustModels: ["verified-by-concordium-zkp", "cis-8004", "x402-sponsored"],
      cardHash: rec.cardHash,
    };
  }

  exportA2AAgentCard() {
    const primary = this.listAgents()[0];
    return {
      protocolVersion: "0.3.0",
      name: primary?.name || "VeriGuard CCD Agent",
      description: primary?.description || "Trusted Agent with Concordium ZKP Badge, CIS-8004 Registry, and x402 Sponsored Payments.",
      url: this.baseUrl,
      capabilities: { streaming: false, pushNotifications: false, stateTransitionHistory: true },
      authentication: {
        schemes: ["ConcordiumZKP", "x402-Sponsored-CCD"],
        did: primary?.agentDid || null,
        registry: primary?.agentId || null,
      },
      skills: [
        { id: "verify-zkp-badge", name: "Verify Concordium ZKP Identity Badge" },
        { id: "cis8004-registry", name: "Resolve CIS-8004 / ERC-8004 Agent Card" },
        { id: "x402-paywall", name: "Execute x402 Sponsored Testnet Payment" },
      ],
    };
  }
}
