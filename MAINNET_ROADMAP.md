# VeriGuard CCD — Mainnet Transition & 75M CCD Grants Roadmap

VeriGuard CCD is architected so every Testnet primitive maps 1:1 to Concordium Mainnet production infrastructure and enterprise AI agent deployments.

## Phase 1: Concordium Testnet & Hackathon Proof (Current)
- **Verified by Concordium ZKP Statement Engine (`src/zkpBadge.mjs`):** Privacy-preserving verification of `ageOver18` + `nonSanctionedJurisdiction` + `idDocIssuer` binding `did:ccd:testnet:<account>` with zero PII exposure and revocability.
- **CIS-8004 / ERC-8004 Agent Registry (`src/cis8004Registry.mjs`):** SHA-256 tamper-evident agent cards exporting both standard A2A `/.well-known/agent.json` and EVM ERC-8004 registration metadata.
- **x402 Sponsored Payment Middleware (`src/x402Gateway.mjs`):** HTTP `402 -> 200` settlement gate enforcing ZKP badge validity, per-transaction/daily spend caps, and replay-proof nonces.
- **MCP + Live Testnet Telemetry (`src/mcpServer.mjs`, `src/concordiumClient.mjs`):** JSON-RPC 2.0 MCP tools integrated with live `wallet-proxy.testnet.concordium.com` Identity Provider and Bulletproof parameter feeds.

## Phase 2: On-Chain CIS-8004 Contract & PLT Stablecoin Rail (Week 1–4 Post-Hackathon)
1. Deploy Rust **CIS-8004 Registry** smart contract to Concordium Testnet & Mainnet using Concordium's native account-level identity checks.
2. Connect live Web3 ID statement generation via Concordium Mobile/Browser Wallet so operators sign cryptographic proofs backed by EU eIDAS Identity Providers.
3. Upgrade x402 settlement from microCCD to Concordium **Protocol-Level Tokens (PLT EUR/USD stablecoins)** with merchant-sponsored gas relays (agents pay zero CCD gas).

## Phase 3: Multi-Chain x402 Accountability Bridge & Grants Scaling (Month 2–3)
1. Bridge Solana & Base x402 agent wallets (such as our `PayGuard x402` and `DeltaShield` risk engines) to carry verifiable `Verified by Concordium` badges across EVM and Solana DeFi workflows.
2. Introduce tiered compliance SLAs: autonomous trading/research agents holding verified CIS-8004 cards + high x402 reputation scores qualify for institutional API tiers and higher spend limits.
3. Track real Mainnet KPIs for Concordium 75M CCD Grants milestones: active verified agent DIDs, monthly x402 settled volume in PLT stablecoins, and third-party MCP/A2A tool integrations.
