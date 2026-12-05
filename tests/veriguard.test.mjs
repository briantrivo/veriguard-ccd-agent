import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { ConcordiumClient, buildCcdExplorerUrl, buildCcdScanUrl, isValidConcordiumAddress } from "../src/concordiumClient.mjs";
import { ZkpBadgeVerifier, createIdentityProofFixture, buildStatementChallenge } from "../src/zkpBadge.mjs";
import { Cis8004Registry, DEFAULT_SEED_ACCOUNT } from "../src/cis8004Registry.mjs";
import { X402SponsoredGateway } from "../src/x402Gateway.mjs";
import { McpServerHandler } from "../src/mcpServer.mjs";
import { createApp } from "../src/server.mjs";

const SAMPLE_ADDR_2 = "3Z7kP9mL2nQ4rT6vB8xC1dF5hJ7kM9nP2qR4sT6vW8xY1zB3cD";

test("1. ZKP badge verifier accepts valid commitment and omits PII", () => {
  const verifier = new ZkpBadgeVerifier();
  const proof = createIdentityProofFixture({
    agentDid: `did:ccd:testnet:${DEFAULT_SEED_ACCOUNT}`,
    accountAddress: DEFAULT_SEED_ACCOUNT,
    jurisdictionCode: "VN",
  });
  const res = verifier.verify(proof);
  assert.equal(res.valid, true);
  assert.equal(res.badge, "verified-by-concordium");
  assert.equal(res.piiDisclosed, false);
});

test("2. ZKP badge verifier rejects tampered commitment, sanctioned jurisdiction, and expired proofs", () => {
  const verifier = new ZkpBadgeVerifier();
  const good = createIdentityProofFixture({
    agentDid: `did:ccd:testnet:${DEFAULT_SEED_ACCOUNT}`,
    accountAddress: DEFAULT_SEED_ACCOUNT,
  });

  const tampered = { ...good, proofCommitment: "0".repeat(64) };
  assert.equal(verifier.verify(tampered).valid, false);

  const sanctioned = createIdentityProofFixture({
    agentDid: `did:ccd:testnet:${SAMPLE_ADDR_2}`,
    accountAddress: SAMPLE_ADDR_2,
    jurisdictionCode: "KP",
  });
  assert.equal(verifier.verify(sanctioned).valid, false);

  const expired = createIdentityProofFixture({
    agentDid: `did:ccd:testnet:${SAMPLE_ADDR_2}`,
    accountAddress: SAMPLE_ADDR_2,
    expiresAt: new Date(Date.now() - 60_000).toISOString(),
  });
  assert.equal(verifier.verify(expired).valid, false);
});

test("3. CIS-8004 registry registers agent, preserves SHA-256 integrity, and exports ERC-8004 metadata", () => {
  const verifier = new ZkpBadgeVerifier();
  const registry = new Cis8004Registry({ zkpVerifier: verifier, baseUrl: "https://veriguard.test" });
  const agentDid = `did:ccd:testnet:${SAMPLE_ADDR_2}`;
  const proof = createIdentityProofFixture({ agentDid, accountAddress: SAMPLE_ADDR_2 });

  const reg = registry.registerAgent({
    name: "DeltaShield-Concordium-Bridge",
    agentDid,
    accountAddress: SAMPLE_ADDR_2,
    zkpProof: proof,
  });
  assert.equal(reg.ok, true);
  assert.equal(reg.agent.agentId, "cis8004:testnet:2");

  const integrity = registry.verifyCardIntegrity(agentDid);
  assert.equal(integrity.valid, true);

  const erc8004 = registry.exportErc8004Metadata(agentDid);
  assert.equal(erc8004.type, "https://eips.ethereum.org/EIPS/eip-8004#registration-v1");
  assert.equal(erc8004.registrations.length, 2);
});

test("4. Unpaid HTTP request to protected API returns HTTP 402 with sponsored Concordium Testnet challenge", async () => {
  const { server } = createApp({ fetchImpl: async () => new Response("[]", { status: 200 }) });
  await new Promise((resolve) => server.listen(0, resolve));
  try {
    const port = server.address().port;
    const res = await fetch(`http://127.0.0.1:${port}/api/protected/market-intel`);
    assert.equal(res.status, 402);
    assert.ok(res.headers.get("payment-required"));
    const body = await res.json();
    assert.equal(body.paymentRequired.network, "concordium:testnet");
    assert.equal(body.paymentRequired.sponsoredFee, true);
    assert.equal(body.paymentRequired.requiredBadge, "verified-by-concordium");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("5. Paid HTTP 402 flow succeeds for Verified CIS-8004 agent and increments reputation", async () => {
  const { server, registry } = createApp({ fetchImpl: async () => new Response("[]", { status: 200 }) });
  await new Promise((resolve) => server.listen(0, resolve));
  try {
    const port = server.address().port;
    const agentDid = `did:ccd:testnet:${DEFAULT_SEED_ACCOUNT}`;
    const nonce = crypto.randomBytes(8).toString("hex");
    const res = await fetch(`http://127.0.0.1:${port}/api/protected/market-intel`, {
      headers: {
        "X-AGENT-DID": agentDid,
        "X-PAYMENT": JSON.stringify({ nonce, amountMicroCcd: 25000, sponsoredFee: true }),
      },
    });
    assert.equal(res.status, 200);
    assert.ok(res.headers.get("x-payment-response"));
    const body = await res.json();
    assert.equal(body.access, "granted");
    assert.equal(body.receipt.sponsoredFee, true);
    assert.match(body.receipt.ccdExplorerUrl, /^https:\/\/ccdexplorer\.io\/testnet\/transaction\//);
    assert.equal(registry.getAgent(agentDid).reputationScore, 105);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("6. Replay attack with reused nonce returns HTTP 409 Conflict", () => {
  const verifier = new ZkpBadgeVerifier();
  const registry = new Cis8004Registry({ zkpVerifier: verifier });
  const gateway = new X402SponsoredGateway({ registry, zkpVerifier: verifier });
  const agentDid = `did:ccd:testnet:${DEFAULT_SEED_ACCOUNT}`;

  const first = gateway.processPaidRequest({
    agentDid,
    paymentPayload: { nonce: "nonce-once-001", amountMicroCcd: 25000 },
  });
  assert.equal(first.httpStatus, 200);

  const replay = gateway.processPaidRequest({
    agentDid,
    paymentPayload: { nonce: "nonce-once-001", amountMicroCcd: 25000 },
  });
  assert.equal(replay.httpStatus, 409);
  assert.match(replay.error, /Replay detected/i);
});

test("7. Revoked or unregistered agent is blocked (403) even when supplying payment header", () => {
  const verifier = new ZkpBadgeVerifier();
  const registry = new Cis8004Registry({ zkpVerifier: verifier });
  const gateway = new X402SponsoredGateway({ registry, zkpVerifier: verifier });
  const seedDid = `did:ccd:testnet:${DEFAULT_SEED_ACCOUNT}`;

  const unreg = gateway.processPaidRequest({
    agentDid: "did:ccd:testnet:UnregisteredAgent111",
    paymentPayload: { nonce: "n-unreg", amountMicroCcd: 25000 },
  });
  assert.equal(unreg.httpStatus, 403);

  registry.revokeAgent(seedDid);
  const revoked = gateway.processPaidRequest({
    agentDid: seedDid,
    paymentPayload: { nonce: "n-revoked", amountMicroCcd: 25000 },
  });
  assert.equal(revoked.httpStatus, 403);
  assert.match(revoked.error, /revoked/i);
});

test("8. Per-transaction and daily spend policy limits enforce HTTP 403 guardrails", () => {
  const verifier = new ZkpBadgeVerifier();
  const registry = new Cis8004Registry({ zkpVerifier: verifier });
  const gateway = new X402SponsoredGateway({ registry, zkpVerifier: verifier });
  const seedDid = `did:ccd:testnet:${DEFAULT_SEED_ACCOUNT}`;

  const overPerTx = gateway.processPaidRequest({
    agentDid: seedDid,
    paymentPayload: { nonce: "n-cap-1", amountMicroCcd: 900000 },
  });
  assert.equal(overPerTx.httpStatus, 403);
  assert.match(overPerTx.error, /per-tx cap/i);

  for (let i = 0; i < 4; i++) {
    const ok = gateway.processPaidRequest({
      agentDid: seedDid,
      paymentPayload: { nonce: `n-daily-${i}`, amountMicroCcd: 500000 },
    });
    assert.equal(ok.httpStatus, 200);
  }
  const overDaily = gateway.processPaidRequest({
    agentDid: seedDid,
    paymentPayload: { nonce: "n-daily-overflow", amountMicroCcd: 25000 },
  });
  assert.equal(overDaily.httpStatus, 403);
  assert.match(overDaily.error, /Daily spend cap exceeded/i);
});

test("9. MCP JSON-RPC server supports initialize, tools/list, and all tools/call invocations", async () => {
  const mockFetch = async (u) => {
    if (String(u).includes("ip_info")) {
      return new Response(JSON.stringify([{ ipInfo: { ipIdentity: 0, ipDescription: { name: "IdP-0" } }, arsInfos: { 1: {} } }]), { status: 200 });
    }
    return new Response(JSON.stringify({ v: 0, value: { bulletproofGenerators: "abcd", genesisString: "001122" } }), { status: 200 });
  };
  const client = new ConcordiumClient({ fetchImpl: mockFetch });
  const verifier = new ZkpBadgeVerifier();
  const registry = new Cis8004Registry({ zkpVerifier: verifier });
  const gateway = new X402SponsoredGateway({ registry, zkpVerifier: verifier });
  const mcp = new McpServerHandler({ concordiumClient: client, zkpVerifier: verifier, registry, x402Gateway: gateway });

  const init = await mcp.handleJsonRpc({ jsonrpc: "2.0", id: 1, method: "initialize" });
  assert.equal(init.result.serverInfo.name, "veriguard-ccd-mcp");

  const list = await mcp.handleJsonRpc({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.equal(list.result.tools.length, 4);

  const seedDid = `did:ccd:testnet:${DEFAULT_SEED_ACCOUNT}`;
  const cardCall = await mcp.handleJsonRpc({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "resolve_cis8004_agent_card", arguments: { agentDid: seedDid } },
  });
  assert.equal(cardCall.result.structuredContent.found, true);
  assert.equal(cardCall.result.structuredContent.integrity.valid, true);

  const netCall = await mcp.handleJsonRpc({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "inspect_concordium_testnet_status", arguments: {} },
  });
  assert.equal(netCall.result.structuredContent.live, true);
  assert.equal(netCall.result.structuredContent.identityProviders[0].name, "IdP-0");
});

test("10. A2A /.well-known/agent.json and Concordium address/explorer helpers work cleanly", async () => {
  const { server } = createApp({ fetchImpl: async () => { throw new Error("offline"); } });
  await new Promise((resolve) => server.listen(0, resolve));
  try {
    const port = server.address().port;
    const res = await fetch(`http://127.0.0.1:${port}/.well-known/agent.json`);
    assert.equal(res.status, 200);
    const a2a = await res.json();
    assert.equal(a2a.protocolVersion, "0.3.0");
    assert.ok(a2a.authentication.schemes.includes("ConcordiumZKP"));

    const netRes = await fetch(`http://127.0.0.1:${port}/api/testnet/status`);
    assert.equal(netRes.status, 200);
    const netBody = await netRes.json();
    assert.equal(netBody.live, false);

    assert.equal(isValidConcordiumAddress(DEFAULT_SEED_ACCOUNT), true);
    assert.equal(buildCcdExplorerUrl("a".repeat(64)), `https://ccdexplorer.io/testnet/transaction/${"a".repeat(64)}`);
    assert.equal(buildCcdScanUrl("a".repeat(64)), `https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=${"a".repeat(64)}`);
    assert.equal(buildStatementChallenge(DEFAULT_SEED_ACCOUNT).statement.length, 3);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
