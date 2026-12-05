# VeriGuard CCD — Encode Club Concordium Trusted Agents Hackathon Submission Pack

> **Status:** **SUBMITTED (`Checkpoint 2/2: Final Submissions`)** on Encode Club (`View / Edit Submission` confirmed `2026-12-05`). Code, Tests (10/10 PASS), Live GitHub Pages (`HTTP 200`), 1080p Narrated Demo Video on YouTube (`https://youtu.be/x4wY4eoYc38`), and finalized Concordium Testnet account & memo transaction (`HTTP 200` on CCDExplorer) are all verified and live.

---

## 1. Project Identity & Links
- **Project Name:** VeriGuard CCD
- **Encode Club Project Page:** `https://www.encodeclub.com/my-programmes/concordium-trusted-agents-hackathon` (join code `fd525a8c`, track: `Make your Agents Accountable with Concordium`)
- **Tagline:** Privacy-Preserving ZKP Accountability, CIS-8004 Reputation & Sponsored x402 Payment Gateway for Autonomous AI Agents on Concordium
- **Public GitHub Repo:** `https://github.com/briantrivo/veriguard-ccd-agent`
- **Live Interactive Web Demo (GitHub Pages):** `https://briantrivo.github.io/veriguard-ccd-agent/`
- **Public YouTube Demo Video (`1920x1080`, `76.21s`, verified `oEmbed HTTP 200`):** `https://youtu.be/x4wY4eoYc38` (`https://www.youtube.com/watch?v=x4wY4eoYc38`)
- **Local Demo Video Artifact:** `demo/veriguard_ccd_demo_1080p.mp4`
- **Finalized Concordium Testnet Account (`20,000 CCD` Testnet):** `4djBKEdaoKD1TgCuCamw6S6KxeRoGFahv1ayEgzDq6mpY5gV7R` (`https://ccdexplorer.io/testnet/account/4djBKEdaoKD1TgCuCamw6S6KxeRoGFahv1ayEgzDq6mpY5gV7R`)
- **CredentialDeployment TX (Finalized):** `f11e55dce84755c76d76ea3338488ac6cb8bac0fd2c7c1b77df1fa9606b77889`
- **Finalized `TransferWithMemo` TX (`1 CCD`, memo `VeriGuard-CCD|CIS-8004|github.com/briantrivo/veriguard-ccd-agent`):** `https://ccdexplorer.io/testnet/transaction/140995bcd7121bf1ee8537c545b975c53941edf5321b06b5442087e466e42ab2`

---

## 2. Hackathon Submission Answers (Copy-Paste Ready)

### Project Description (What we built, how it works, & Concordium components used)
**VeriGuard CCD** is a trust, compliance, and micro-payment control plane for autonomous AI agents built natively for the Concordium ecosystem:

1. **Human Accountability via Concordium Web3 ID ZKP (`src/zkpBadge.mjs`):**
   Agents prove operator eligibility (such as `ageOver18` and non-sanctioned jurisdiction exclusion) via cryptographic Pedersen commitments without exposing or storing any underlying PII on-chain or in gateway logs. Tampered commitments, expired proofs, and sanctioned jurisdictions are deterministically rejected.

2. **CIS-8004 On-Chain Agent Identity & Reputation Registry (`src/cis8004Registry.mjs`):**
   Binds each verified agent DID (`did:ccd:testnet:...`) to a CIS-8004 identity card backed by SHA-256 metadata integrity digests, active revocation flags, reputation scoring, and cross-ecosystem `ERC-8004` handle compatibility.

3. **Gasless Sponsored x402 Payment Gateway & Policy Guardrails (`src/x402Gateway.mjs`):**
   Protected API endpoints issue standard `HTTP 402 Payment Required` challenges (`PAYMENT-REQUIRED` header) for micro-payments (`25,000 microCCD` default, sponsor-relayed so the agent does not need native gas beforehand). The gateway verifies agent revocation status, per-transaction and daily spend caps (`403 Forbidden`), and single-use replay nonces (`409 Conflict`) before settling (`HTTP 200` + `X-PAYMENT-RESPONSE`) and incrementing on-chain-aligned reputation.

4. **MCP & A2A Discovery Native (`src/mcpServer.mjs`, `/.well-known/agent.json`):**
   Exposes a JSON-RPC 2.0 Model Context Protocol (`POST /mcp`) server with tools for verifying Web3 ID statements, registering/resolving CIS-8004 agents, and settling x402 charges, alongside an A2A Agent Card manifest.

5. **Live Concordium Testnet Connectivity (`src/concordiumClient.mjs`, `scripts/probe_testnet.mjs`):**
   Queries live Concordium Testnet telemetry directly from `wallet-proxy.testnet.concordium.com` (`/v0/global`, `/v1/ip_info` listing `Test IDP (Personal)`, `Digital Trust Solutions TestNet`, and `Dataspike`) and Testnet gRPC endpoints (`https://grpc.testnet.concordium.com:20000`).

> **Verified On-Chain Testnet Proof:** Provisioned a real Concordium Testnet identity via `Test IDP (Personal)`, deployed account `4djBKEdaoKD1TgCuCamw6S6KxeRoGFahv1ayEgzDq6mpY5gV7R` (`CredentialDeployment` TX `f11e55dce84755c76d76ea3338488ac6cb8bac0fd2c7c1b77df1fa9606b77889`), claimed 20,000 Testnet CCD faucet (`be15a25efb79740303e3479c554188f50c9d3a164d71b44b4748a815d6012f2a`), and finalized a `TransferWithMemo` transaction (`140995bcd7121bf1ee8537c545b975c53941edf5321b06b5442087e466e42ab2`, memo `VeriGuard-CCD|CIS-8004|github.com/briantrivo/veriguard-ccd-agent`) on `https://ccdexplorer.io/testnet/transaction/140995bcd7121bf1ee8537c545b975c53941edf5321b06b5442087e466e42ab2`.

---

### Path to Production (Mainnet Rollout — see `MAINNET_ROADMAP.md`)
1. Replace the local Web3 ID ZKP verification shim with Concordium's on-chain/Web3 ID Anchor verification smart contract and official IdP public keys.
2. Deploy the **CIS-8004 Registry** contract to Concordium Mainnet (`cis2` / `cis4`-compatible identity + reputation state) with governance-controlled revocations.
3. Run a hardened Sponsor Relayer (`PLT` / `CCD` fee sponsorship) with HSM/MPC key custody, rate-limiting, and Redis/Postgres replay-nonce persistence.
4. Connect Mainnet CCDExplorer & telemetry webhooks (`grpc.mainnet.concordium.software:20000`) for live audit trails.

---

## 3. Verification Summary
- **Unit & Integration Test Suite:** `npm test` (`node --test tests/*.test.mjs`) -> **10/10 PASS, 0 FAIL, 0 SKIPPED**.
- **Demo Video Verification:** `ffprobe` verified `h264` (`1920x1080`), `aac` (`24000 Hz`, mono), duration `76.21s` (`< 3 min` limit).
- **Live Hosting Verification:** `https://briantrivo.github.io/veriguard-ccd-agent/` live via GitHub Pages (`HTTP 200`).
