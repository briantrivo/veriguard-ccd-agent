const endpoints = [
  "https://api-ccdscan.testnet.concordium.com/rest/chain",
  "https://api-ccdscan.testnet.concordium.com/rest/blocks?limit=1",
  "https://api.ccdexplorer.io/v2/testnet/blocks/last/1",
  "https://wallet-proxy.testnet.concordium.com/v0/global",
  "https://wallet-proxy.testnet.concordium.com/v1/ip_info"
];

for (const u of endpoints) {
  try {
    const res = await fetch(u, { headers: { "User-Agent": "VeriGuardCCD/1.0" }, signal: AbortSignal.timeout(8000) });
    const txt = await res.text();
    console.log("OK", res.status, u, "->", txt.slice(0, 280));
  } catch (e) {
    console.log("ERR", u, e.message);
  }
}
