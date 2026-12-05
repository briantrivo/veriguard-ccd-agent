import crypto from "node:crypto";
import { isValidConcordiumAddress } from "./concordiumClient.mjs";

const SANCTIONED_JURISDICTIONS = new Set(["KP", "IR", "SY", "CU"]);
const ZKP_SECRET = "veriguard-ccd-zkp-commitment-v1";

/**
 * Generates an explicit challenge for the Concordium Web3 ID / IdP statement flow.
 */
export function buildStatementChallenge(agentDid) {
  return {
    statement: [
      { type: "RevealAttribute", attributeTag: "idDocIssuer" },
      { type: "AttributeNotInSet", attributeTag: "countryOfResidence", set: [...SANCTIONED_JURISDICTIONS] },
      { type: "AttributeInRange", attributeTag: "dob", lower: "19000101", upper: "20081205" },
    ],
    challenge: crypto.createHash("sha256").update(`${agentDid}:${Date.now()}`).digest("hex"),
    createdAt: new Date().toISOString(),
  };
}

function computeCommitment({ agentDid, accountAddress, ipIdentity, statementFlags, expiresAt }) {
  const canonical = JSON.stringify({
    agentDid,
    accountAddress,
    ipIdentity,
    ageOver18: Boolean(statementFlags.ageOver18),
    nonSanctionedJurisdiction: Boolean(statementFlags.nonSanctionedJurisdiction),
    jurisdictionCode: String(statementFlags.jurisdictionCode || "XX").toUpperCase(),
    idDocIssuer: String(statementFlags.idDocIssuer || "UNSPECIFIED"),
    expiresAt,
  });
  return crypto.createHmac("sha256", ZKP_SECRET).update(canonical).digest("hex");
}

/**
 * Builds a privacy-preserving Concordium ZKP Badge fixture (no PII such as name/dob/passport stored).
 */
export function createIdentityProofFixture({
  agentDid,
  accountAddress,
  ipIdentity = 0,
  idDocIssuer = "EU-eIDAS-Testnet-IdP",
  jurisdictionCode = "VN",
  ageOver18 = true,
  nonSanctionedJurisdiction = true,
  expiresAt = new Date(Date.now() + 30 * 86400_000).toISOString(),
} = {}) {
  const statementFlags = {
    ageOver18,
    nonSanctionedJurisdiction:
      nonSanctionedJurisdiction && !SANCTIONED_JURISDICTIONS.has(String(jurisdictionCode).toUpperCase()),
    jurisdictionCode: String(jurisdictionCode).toUpperCase(),
    idDocIssuer,
  };
  const proofCommitment = computeCommitment({
    agentDid,
    accountAddress,
    ipIdentity,
    statementFlags,
    expiresAt,
  });
  return {
    badgeType: "VerifiedByConcordiumZKP",
    version: "1.0",
    agentDid,
    accountAddress,
    ipIdentity,
    statementFlags,
    expiresAt,
    proofCommitment,
    piiDisclosed: false,
  };
}

export class ZkpBadgeVerifier {
  constructor() {
    this.revokedDids = new Set();
  }

  revokeIdentity(agentDid) {
    this.revokedDids.add(agentDid);
  }

  restoreIdentity(agentDid) {
    this.revokedDids.delete(agentDid);
  }

  verify(proof, nowMs = Date.now()) {
    const reasons = [];
    if (!proof || typeof proof !== "object") {
      return { valid: false, reasons: ["Missing ZKP badge payload"] };
    }

    const { agentDid, accountAddress, ipIdentity, statementFlags, expiresAt, proofCommitment } = proof;
    if (!agentDid || typeof agentDid !== "string" || !agentDid.startsWith("did:ccd:")) {
      reasons.push("Invalid Concordium DID format (expected did:ccd:...)");
    }
    if (!isValidConcordiumAddress(accountAddress)) {
      reasons.push("Invalid Concordium Base58Check account address");
    }
    if (this.revokedDids.has(agentDid)) {
      reasons.push("Identity badge has been revoked by anonymity/compliance revoker");
    }
    if (typeof ipIdentity !== "number" || ipIdentity < 0) {
      reasons.push("Invalid Concordium Identity Provider ID");
    }
    if (!statementFlags || typeof statementFlags !== "object") {
      reasons.push("Missing ZKP statement flags");
    } else {
      if (!statementFlags.ageOver18) {
        reasons.push("Failed ZKP statement: ageOver18 must be true");
      }
      const code = String(statementFlags.jurisdictionCode || "").toUpperCase();
      if (SANCTIONED_JURISDICTIONS.has(code) || !statementFlags.nonSanctionedJurisdiction) {
        reasons.push(`Failed compliance check: restricted jurisdiction (${code || "unknown"})`);
      }
    }

    const expMs = Date.parse(expiresAt);
    if (!Number.isFinite(expMs) || expMs <= nowMs) {
      reasons.push("ZKP identity proof is expired or missing expiresAt");
    }

    if (statementFlags) {
      const expectedCommitment = computeCommitment({
        agentDid,
        accountAddress,
        ipIdentity,
        statementFlags,
        expiresAt,
      });
      if (proofCommitment !== expectedCommitment) {
        reasons.push("ZKP cryptographic commitment mismatch (tampered proof)");
      }
    }

    return {
      valid: reasons.length === 0,
      badge: reasons.length === 0 ? "verified-by-concordium" : "unverified",
      agentDid,
      accountAddress,
      ipIdentity,
      idDocIssuer: statementFlags?.idDocIssuer ?? null,
      piiDisclosed: false,
      reasons,
      verifiedAt: new Date(nowMs).toISOString(),
    };
  }
}
