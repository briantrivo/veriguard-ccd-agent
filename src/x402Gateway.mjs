import crypto from "node:crypto";
import { buildCcdExplorerUrl, buildCcdScanUrl } from "./concordiumClient.mjs";

const MERCHANT_ACCOUNT = "3W9xL4pN2mK8qR5vT7yB1zC6dF9hJ3nP5sV7wX2bY4cE6gH8kM";

export class X402SponsoredGateway {
  constructor({ registry, zkpVerifier, priceMicroCcd = 25000 } = {}) {
    this.registry = registry;
    this.zkpVerifier = zkpVerifier;
    this.priceMicroCcd = priceMicroCcd;
    this.usedNonces = new Set();
    this.receipts = [];
  }

  buildPaymentChallenge(resource = "/api/protected/market-intel") {
    const nonce = crypto.randomBytes(12).toString("hex");
    return {
      x402Version: 1,
      scheme: "exact-sponsored",
      network: "concordium:testnet",
      asset: "CCD",
      sponsoredFee: true,
      feeSponsorDid: `did:ccd:testnet:${MERCHANT_ACCOUNT}`,
      payTo: MERCHANT_ACCOUNT,
      maxAmountMicroCcd: this.priceMicroCcd,
      resource,
      requiredBadge: "verified-by-concordium",
      nonce,
      expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
    };
  }

  processPaidRequest({ agentDid, paymentPayload, resource = "/api/protected/market-intel" } = {}) {
    if (!agentDid) {
      return {
        httpStatus: 403,
        error: "Missing X-AGENT-DID header: CIS-8004 identity required before x402 settlement.",
      };
    }

    const record = this.registry.getRawRecord(agentDid);
    if (!record) {
      return {
        httpStatus: 403,
        error: `Unregistered agent ${agentDid}: agent must hold a CIS-8004 card.`,
      };
    }
    if (record.status !== "active") {
      return {
        httpStatus: 403,
        error: `Agent ${agentDid} is ${record.status} and cannot execute x402 payments.`,
      };
    }

    const zkpResult = this.zkpVerifier.verify(record.zkpProof);
    if (!zkpResult.valid) {
      return {
        httpStatus: 403,
        error: `Verified-by-Concordium ZKP badge invalid or revoked: ${zkpResult.reasons.join("; ")}`,
      };
    }

    if (!paymentPayload || typeof paymentPayload !== "object") {
      return {
        httpStatus: 402,
        challenge: this.buildPaymentChallenge(resource),
        error: "Payment payload required (HTTP 402).",
      };
    }

    const { nonce, amountMicroCcd, sponsoredFee = true, sponsorSignature, txHash } = paymentPayload;
    if (!nonce || typeof nonce !== "string") {
      return { httpStatus: 400, error: "Invalid payment nonce." };
    }
    if (this.usedNonces.has(nonce)) {
      return {
        httpStatus: 409,
        error: `Replay detected: nonce ${nonce} has already been settled.`,
      };
    }

    const amount = Number(amountMicroCcd);
    if (!Number.isFinite(amount) || amount < this.priceMicroCcd) {
      return {
        httpStatus: 402,
        challenge: this.buildPaymentChallenge(resource),
        error: `Insufficient payment: required ${this.priceMicroCcd} microCCD, got ${amountMicroCcd}.`,
      };
    }

    if (amount > record.spendPolicy.maxPerTxMicroCcd) {
      return {
        httpStatus: 403,
        error: `Spend policy violation: ${amount} microCCD exceeds per-tx cap (${record.spendPolicy.maxPerTxMicroCcd} microCCD).`,
      };
    }

    if (record.totalSpentMicroCcd + amount > record.spendPolicy.dailyCapMicroCcd) {
      return {
        httpStatus: 403,
        error: `Daily spend cap exceeded for ${agentDid} (limit ${record.spendPolicy.dailyCapMicroCcd} microCCD).`,
      };
    }

    this.usedNonces.add(nonce);
    const settledTxHash =
      typeof txHash === "string" && /^[0-9a-fA-F]{64}$/.test(txHash)
        ? txHash
        : crypto.createHash("sha256").update(`${agentDid}:${nonce}:${amount}:${Date.now()}`).digest("hex");

    const updatedAgent = this.registry.recordSettledPayment(agentDid, amount);
    const receipt = {
      settled: true,
      protocol: "x402-concordium-sponsored",
      network: "concordium:testnet",
      agentDid,
      agentId: record.agentId,
      badge: zkpResult.badge,
      amountMicroCcd: amount,
      sponsoredFee: Boolean(sponsoredFee),
      sponsorSignature: sponsorSignature || `sponsor_sig_${settledTxHash.slice(0, 16)}`,
      nonce,
      txHash: settledTxHash,
      ccdExplorerUrl: buildCcdExplorerUrl(settledTxHash, "testnet"),
      ccdScanUrl: buildCcdScanUrl(settledTxHash, "testnet"),
      settledAt: new Date().toISOString(),
      newReputationScore: updatedAgent.reputationScore,
    };

    this.receipts.unshift(receipt);
    return { httpStatus: 200, receipt, agent: updatedAgent };
  }

  getReceiptHistory() {
    return this.receipts;
  }
}
