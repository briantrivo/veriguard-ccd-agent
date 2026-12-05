# VeriGuard CCD — Trust & Accountability Layer for Autonomous AI Agents

**Built for the Concordium Trusted Agents Hackathon (Encode Club)**

`VeriGuard CCD` turns anonymous, unaccountable AI agents into **Verified, Policy-Governed, x402-Paying Economic Actors** powered by **Concordium Zero-Knowledge Proofs**, **CIS-8004 / ERC-8004 Agent Cards**, **Fee-Sponsored x402 Payments**, and **MCP / A2A interoperability**.

Live Interactive Console (GitHub Pages): `https://briantrivo.github.io/veriguard-ccd-agent/`
YouTube Demo Video (`76.21s`, 1080p): `https://youtu.be/x4wY4eoYc38`
Finalized Concordium Testnet Memo TX (`CCDExplorer`): `https://ccdexplorer.io/testnet/transaction/140995bcd7121bf1ee8537c545b975c53941edf5321b06b5442087e466e42ab2`
Finalized Concordium Testnet Account: `4djBKEdaoKD1TgCuCamw6S6KxeRoGFahv1ayEgzDq6mpY5gV7R` (`https://ccdexplorer.io/testnet/account/4djBKEdaoKD1TgCuCamw6S6KxeRoGFahv1ayEgzDq6mpY5gV7R`)
Submission Pack: [ENCODE_SUBMISSION_PACK.md](./ENCODE_SUBMISSION_PACK.md)
1080p Narrated Demo Video MP4: [demo/veriguard_ccd_demo_1080p.mp4](./demo/veriguard_ccd_demo_1080p.mp4) (rendered via `python demo/build_demo_video.py`)

---

## Architecture

```text
AI Agent (Solana / EVM / MCP Client)
   │
   ├─► 1. Verified by Concordium ZKP Badge (src/zkpBadge.mjs)
   │       • Proves adult, non-sanctioned jurisdiction, valid IdP without exposing PII
   │       • Supports instant anonymity/compliance revocation
   │
   ├─► 2. CIS-8004 / ERC-8004 Registry (src/cis8004Registry.mjs)
   │       • Binds did:ccd:testnet:<account> + ERC-8004 handle + Spend Policy Caps
   │       • SHA-256 tamper-evident Card Hash + A2A /.well-known/agent.json
   │
   ├─► 3. x402 Sponsored Testnet Gateway (src/x402Gateway.mjs)
   │       • Unpaid request -> HTTP 402 (PAYMENT-REQUIRED: concordium:testnet, sponsoredFee: true)
   │       • Paid request   -> Enforces ZKP Badge + Spend Caps + Nonce Replay Guard -> HTTP 200
   │       • Outputs X-PAYMENT-RESPONSE settlement receipt + CCDExplorer link
   │
   └─► 4. MCP Server + Live Concordium Testnet Telemetry (src/mcpServer.mjs, src/concordiumClient.mjs)
           • JSON-RPC 2.0 POST /mcp with 4 tools
           • Live queries to wallet-proxy.testnet.concordium.com (/v1/ip_info, /v0/global)
```

---

## Quickstart (Zero Capital Required)

Requires **Node.js `>= 20`** (tested on `v24.18.0`, zero external dependencies needed).

```bash
npm start
# Open http://localhost:8787
```

Run automated test suite:

```bash
npm test
```

## API & MCP Endpoints

- `GET /api/health` — Service health and registry counters
- `GET /api/testnet/status` — Live Concordium Testnet Identity Providers & cryptographic parameters
- `POST /api/zkp/verify` — Verify Concordium Zero-Knowledge Identity statement (zero PII)
- `POST /api/agents/register` — Register CIS-8004 / ERC-8004 Agent Card with spend caps
- `GET /api/protected/market-intel` — x402 fee-sponsored paywalled API (`402` challenge -> `200` settlement)
- `POST /mcp` — JSON-RPC 2.0 MCP endpoint (`verify_concordium_zkp_badge`, `resolve_cis8004_agent_card`, `execute_x402_sponsored_payment`, `inspect_concordium_testnet_status`)
- `GET /.well-known/agent.json` — Standard A2A capability card

## Mainnet Transition

See [MAINNET_ROADMAP.md](./MAINNET_ROADMAP.md) for the phased Testnet -> Concordium PLT Stablecoins -> Mainnet CIS-8004 contract & cross-chain bridge plan.
