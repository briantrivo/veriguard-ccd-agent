/**
 * Concordium Testnet telemetry & link helper.
 * Queries public Concordium wallet-proxy REST endpoints without requiring native PC/SC deps,
 * and falls back cleanly when running offline or inside isolated unit tests.
 */

const DEFAULT_PROXY_BASE = "https://wallet-proxy.testnet.concordium.com";
const BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]{48,55}$/;
const TX_HASH_REGEX = /^[0-9a-fA-F]{64}$/;

export function isValidConcordiumAddress(address) {
  return typeof address === "string" && BASE58_REGEX.test(address.trim());
}

export function isValidTxHash(txHash) {
  return typeof txHash === "string" && TX_HASH_REGEX.test(txHash.trim());
}

export function buildCcdExplorerUrl(txHash, network = "testnet") {
  const cleanHash = String(txHash || "").trim();
  if (network === "mainnet") {
    return `https://ccdexplorer.io/mainnet/transaction/${cleanHash}`;
  }
  return `https://ccdexplorer.io/testnet/transaction/${cleanHash}`;
}

export function buildCcdScanUrl(txHash, network = "testnet") {
  const cleanHash = String(txHash || "").trim();
  const host = network === "mainnet" ? "ccdscan.io" : "testnet.ccdscan.io";
  return `https://${host}/?dcount=1&dentity=transaction&dhash=${cleanHash}`;
}

export class ConcordiumClient {
  constructor({ proxyBase = DEFAULT_PROXY_BASE, network = "testnet", fetchImpl = globalThis.fetch } = {}) {
    this.proxyBase = proxyBase.replace(/\/+$/, "");
    this.network = network;
    this.fetchImpl = fetchImpl;
  }

  async getIdentityProviders() {
    if (typeof this.fetchImpl !== "function") {
      throw new Error("Fetch implementation unavailable");
    }
    const res = await this.fetchImpl(`${this.proxyBase}/v1/ip_info`, {
      headers: { "User-Agent": "VeriGuardCCD/1.0" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new Error(`Concordium ip_info HTTP ${res.status}`);
    }
    const raw = await res.json();
    const providers = Array.isArray(raw) ? raw : [];
    return providers.map((entry) => ({
      ipIdentity: entry?.ipInfo?.ipIdentity ?? null,
      name: entry?.ipInfo?.ipDescription?.name ?? "Unknown IdP",
      url: entry?.ipInfo?.ipDescription?.url ?? "",
      arsCount: entry?.arsInfos ? Object.keys(entry.arsInfos).length : 0,
    }));
  }

  async getCryptographicParameters() {
    if (typeof this.fetchImpl !== "function") {
      throw new Error("Fetch implementation unavailable");
    }
    const res = await this.fetchImpl(`${this.proxyBase}/v0/global`, {
      headers: { "User-Agent": "VeriGuardCCD/1.0" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new Error(`Concordium global HTTP ${res.status}`);
    }
    const raw = await res.json();
    const value = raw?.value ?? {};
    return {
      version: raw?.v ?? 0,
      hasBulletproofGenerators: typeof value.bulletproofGenerators === "string" && value.bulletproofGenerators.length > 0,
      genesisStringPrefix: typeof value.genesisString === "string" ? value.genesisString.slice(0, 24) : null,
      onChainCommitmentKeyPrefix:
        typeof value.onChainCommitmentKey === "string" ? value.onChainCommitmentKey.slice(0, 24) : null,
    };
  }

  async getTestnetStatus() {
    const checkedAt = new Date().toISOString();
    try {
      const [idps, cryptoParams] = await Promise.all([
        this.getIdentityProviders(),
        this.getCryptographicParameters(),
      ]);
      return {
        network: `concordium:${this.network}`,
        live: true,
        source: this.proxyBase,
        checkedAt,
        identityProviders: idps,
        cryptographicParameters: cryptoParams,
        explorerBase: `https://ccdexplorer.io/${this.network}`,
      };
    } catch (err) {
      return {
        network: `concordium:${this.network}`,
        live: false,
        source: this.proxyBase,
        checkedAt,
        fallbackReason: err.message,
        identityProviders: [
          { ipIdentity: 0, name: "Concordium Testnet IdP (Simulated Fallback)", url: "", arsCount: 1 },
        ],
        cryptographicParameters: {
          version: 0,
          hasBulletproofGenerators: true,
          genesisStringPrefix: null,
          onChainCommitmentKeyPrefix: null,
        },
        explorerBase: `https://ccdexplorer.io/${this.network}`,
      };
    }
  }
}
