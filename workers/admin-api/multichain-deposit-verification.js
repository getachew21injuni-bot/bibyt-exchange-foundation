const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function decimalUnits(value, decimals, label = "deposit amount") {
  const text = String(value ?? "").trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(text)) fail("Enter a valid " + label + ".");
  const [whole, fraction = ""] = text.split(".");
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) fail("Invalid token decimal configuration.", 503);
  if (fraction.length > decimals) fail("The " + label + " has too many decimal places.");
  return BigInt(whole) * (10n ** BigInt(decimals)) + BigInt((fraction + "0".repeat(decimals)).slice(0, decimals) || "0");
}

function result({network, asset, txid, address, amount, blockNumber, confirmations, requiredConfirmations}) {
  return {
    verified: confirmations >= requiredConfirmations,
    status: confirmations >= requiredConfirmations ? "verified" : "confirming",
    network, asset, txid, destination: address, amount: String(amount),
    blockNumber, confirmations, requiredConfirmations
  };
}

async function jsonRequest(url, options = {}, label = "Blockchain provider", fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(url, options);
  } catch {
    fail(label + " is temporarily unavailable. No deposit was credited.", 502);
  }
  if (!response.ok) fail(label + " returned HTTP " + response.status + ". No deposit was credited.", 502);
  try { return await response.json(); }
  catch { fail(label + " returned an invalid response. No deposit was credited.", 502); }
}

async function rpc(url, method, params, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: {"Content-Type":"application/json", Accept:"application/json"},
      body: JSON.stringify({jsonrpc:"2.0", id:1, method, params})
    });
  } catch { fail("Blockchain RPC is temporarily unavailable. No deposit was credited.", 502); }
  if (!response.ok) fail("Blockchain RPC returned HTTP " + response.status + ". No deposit was credited.", 502);
  const data = await response.json().catch(() => null);
  if (!data || data.error || data.result === undefined) fail("Blockchain RPC could not verify this transaction.", 502);
  return data.result;
}

function confirmationsSetting(env, key, fallback) {
  const n = Number(env[key] || fallback);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, 10000) : fallback;
}

function evmNetwork(network) {
  const n = String(network || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  // Resolve explicit chain names before generic token standards. Polygon USDT
  // may be labelled "Polygon (ERC20)", but ERC20 alone must default to Ethereum.
  if (n.includes("POLYGON") || n === "MATIC" || n.includes("POLYGONPOS")) return "POLYGON";
  if (n.includes("BNB") || n.includes("BSC") || n.includes("BEP20")) return "BNB";
  if (n.includes("ETHEREUM") || n === "ETH" || n.includes("ERC20")) return "ETH";
  return null;
}

// Use one canonical chain key for duplicate transaction protection. Admin-entered
// labels may vary, but a transaction hash belongs to one underlying network.
export function canonicalDepositNetwork(network) {
  const n = String(network || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const evm = evmNetwork(network);
  if (evm === "ETH") return "ETHEREUM";
  if (evm === "BNB") return "BNB_SMART_CHAIN";
  if (evm === "POLYGON") return "POLYGON";
  if (n.includes("TRON") || n === "TRC20") return "TRON";
  if (n.includes("SOLANA") || n === "SOL") return "SOLANA";
  if (n === "BTC" || n.includes("BITCOIN")) return "BITCOIN";
  if (n.includes("XRP") || n.includes("XRPL")) return "XRP_LEDGER";
  if (n.includes("LITECOIN") || n === "LTC") return "LITECOIN";
  if (n.includes("DOGE") || n.includes("DOGECOIN")) return "DOGECOIN";
  return n;
}

async function verifyEvm({asset, network, txid, expectedAddress, expectedAmount, env, fetchImpl}) {
  const chain = evmNetwork(network);
  const nativeAsset = chain === "ETH" ? "ETH" : chain === "BNB" ? "BNB" : "POL";
  const isNative = asset === nativeAsset;
  const contractKey = chain + "_" + asset + (chain === "BNB" ? "_BEP20_CONTRACT" : "_ERC20_CONTRACT");
  const contract = String(env[contractKey] || "").trim().toLowerCase();
  if (!isNative && !/^0x[a-f0-9]{40}$/.test(contract)) {
    fail("Automatic verification is not configured for " + asset + " on " + network + ". The token contract must be configured by BIBYT.", 503);
  }
  if (!/^0x[a-f0-9]{64}$/i.test(txid)) fail("Enter a valid " + chain + " transaction hash.");
  if (!/^0x[a-f0-9]{40}$/i.test(expectedAddress)) fail("The receiving address is invalid for " + chain + ".");
  const defaultRpc = chain === "ETH" ? "https://ethereum-rpc.publicnode.com" : chain === "BNB" ? "https://bsc-dataseed.binance.org" : "https://polygon-bor-rpc.publicnode.com";
  const rpcUrl = String(env[chain + "_RPC_URL"] || defaultRpc).trim();
  const expectedChainId = chain === "ETH" ? 1 : chain === "BNB" ? 56 : 137;
  const [chainIdHex, receipt, transaction, latestHex] = await Promise.all([
    rpc(rpcUrl, "eth_chainId", [], fetchImpl),
    rpc(rpcUrl, "eth_getTransactionReceipt", [txid], fetchImpl),
    rpc(rpcUrl, "eth_getTransactionByHash", [txid], fetchImpl),
    rpc(rpcUrl, "eth_blockNumber", [], fetchImpl)
  ]);
  if (Number(BigInt(chainIdHex)) !== expectedChainId) fail("The configured RPC endpoint is not connected to " + (chain === "ETH" ? "Ethereum mainnet" : chain === "BNB" ? "BNB Smart Chain mainnet" : "Polygon PoS mainnet") + ".", 503);
  if (!receipt || !transaction) fail("Transaction was not found on the selected network.");
  if (String(receipt.transactionHash || "").toLowerCase() !== txid.toLowerCase()) fail("The RPC returned a different transaction hash.");
  if (String(receipt.status || "").toLowerCase() !== "0x1") fail("The blockchain transaction did not succeed.");
  const block = Number(BigInt(receipt.blockNumber));
  const latest = Number(BigInt(latestHex));
  if (!Number.isSafeInteger(block) || !Number.isSafeInteger(latest) || latest < block) fail("The transaction confirmation status is unavailable.", 502);
  const min = confirmationsSetting(env, chain + "_MIN_CONFIRMATIONS", chain === "ETH" ? 12 : chain === "BNB" ? 15 : 128);
  const count = latest - block + 1;
  const required = decimalUnits(expectedAmount, isNative ? 18 : Number(env[chain + "_" + asset + "_DECIMALS"] || 18));
  if (required <= 0n) fail("Deposit amount must be greater than zero.");
  let received = 0n;
  if (isNative) {
    if (String(transaction.to || "").toLowerCase() !== expectedAddress.toLowerCase()) fail("This transaction was not sent to the configured BIBYT receiving address.");
    received = BigInt(transaction.value || "0x0");
  } else {
    const destinationTopic = "0x" + expectedAddress.slice(2).toLowerCase().padStart(64, "0");
    for (const log of (receipt.logs || [])) {
      const topics = log.topics || [];
      if (String(log.address || "").toLowerCase() !== contract) continue;
      if (String(topics[0] || "").toLowerCase() !== TRANSFER_TOPIC) continue;
      if (String(topics[2] || "").toLowerCase() !== destinationTopic) continue;
      if (!/^0x[0-9a-f]+$/i.test(String(log.data || ""))) fail("The token transfer amount is malformed.");
      received += BigInt(log.data);
    }
  }
  if (received !== required) fail("The verified on-chain amount sent to BIBYT does not match the submitted amount.");
  return result({network: chain === "ETH" ? "ETHEREUM" : chain === "BNB" ? "BNB_SMART_CHAIN" : "POLYGON", asset, txid:txid.toLowerCase(), address:expectedAddress, amount:expectedAmount, blockNumber:block, confirmations:count, requiredConfirmations:min});
}


function tronBase58Decode(value) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let number = 0n;
  for (const char of String(value || "")) {
    const digit = alphabet.indexOf(char);
    if (digit < 0) fail("The configured Tron address is invalid.");
    number = number * 58n + BigInt(digit);
  }
  const bytes = [];
  while (number > 0n) { bytes.unshift(Number(number & 255n)); number >>= 8n; }
  for (let i = 0; i < String(value).length && value[i] === "1"; i++) bytes.unshift(0);
  return Uint8Array.from(bytes);
}

async function tronAddressHex(value) {
  const input = String(value || "").trim();
  if (/^41[0-9a-f]{40}$/i.test(input)) return input.toLowerCase();
  const decoded = tronBase58Decode(input);
  if (decoded.length !== 25 || decoded[0] !== 0x41) fail("The receiving address or token contract is not a valid Tron mainnet address.");
  const payload = decoded.slice(0, 21);
  const first = new Uint8Array(await crypto.subtle.digest("SHA-256", payload));
  const second = new Uint8Array(await crypto.subtle.digest("SHA-256", first));
  for (let i = 0; i < 4; i++) if (decoded[21 + i] !== second[i]) fail("The Tron address checksum is invalid.");
  return Array.from(payload, byte => byte.toString(16).padStart(2, "0")).join("");
}

async function verifyTron({asset, network, txid, expectedAddress, expectedAmount, env, fetchImpl}) {
  if (asset !== "USDT") fail("Only explicitly configured TRC20 assets can be verified on Tron.");
  if (!/^[0-9a-f]{64}$/i.test(txid)) fail("Enter a valid Tron transaction ID.");
  const contract = String(env.TRON_USDT_TRC20_CONTRACT || "").trim();
  if (!contract) fail("Automatic USDT TRC20 verification is not configured by BIBYT.", 503);
  const [destinationHex, contractHex] = await Promise.all([
    tronAddressHex(expectedAddress),
    tronAddressHex(contract)
  ]);
  const baseUrl = String(env.TRON_RPC_URL || "https://api.trongrid.io").replace(/\/+$/, "");
  const headers = {"Content-Type":"application/json", Accept:"application/json"};
  if (env.TRON_PRO_API_KEY) headers["TRON-PRO-API-KEY"] = String(env.TRON_PRO_API_KEY);
  const post = async (path, body) => {
    let response;
    try { response = await fetchImpl(baseUrl + path, {method:"POST", headers, body:JSON.stringify(body)}); }
    catch { fail("Tron blockchain provider is temporarily unavailable. No deposit was credited.", 502); }
    if (!response.ok) fail("Tron blockchain provider returned HTTP " + response.status + ". No deposit was credited.", 502);
    const data = await response.json().catch(() => null);
    if (!data || data.Error || data.error) fail("Tron blockchain provider could not verify this transaction.", 502);
    return data;
  };
  const [txInfo, transaction, latestBlock] = await Promise.all([
    post("/wallet/gettransactioninfobyid", {value:txid}),
    post("/wallet/gettransactionbyid", {value:txid}),
    post("/wallet/getnowblock", {})
  ]);
  if (!txInfo.id || String(txInfo.id).toLowerCase() !== txid.toLowerCase()) fail("Transaction was not found on Tron mainnet.");
  if (!transaction.txID || String(transaction.txID).toLowerCase() !== txid.toLowerCase()) fail("Tron returned a different transaction ID.");
  if (txInfo.receipt?.result !== "SUCCESS") fail("The Tron transaction did not succeed on-chain.");
  const block = Number(txInfo.blockNumber);
  const latest = Number(latestBlock.block_header?.raw_data?.number);
  if (!Number.isSafeInteger(block) || !Number.isSafeInteger(latest) || latest < block) fail("Tron confirmation status is unavailable.", 502);
  const decimals = Number(env.TRON_USDT_DECIMALS || 6);
  const required = decimalUnits(expectedAmount, decimals);
  if (required <= 0n) fail("Deposit amount must be greater than zero.");
  const destinationTopic = destinationHex.slice(2).toLowerCase().padStart(64, "0");
  let received = 0n;
  for (const log of (txInfo.log || [])) {
    const logContract = String(log.address || "").replace(/^0x/i, "").toLowerCase();
    const normalizedLogContract = logContract.startsWith("41") && logContract.length === 42 ? logContract.slice(2) : logContract;
    if (normalizedLogContract !== contractHex.slice(2).toLowerCase()) continue;
    const topics = log.topics || [];
    if (String(topics[0] || "").replace(/^0x/i, "").toLowerCase() !== TRANSFER_TOPIC.slice(2)) continue;
    if (String(topics[2] || "").replace(/^0x/i, "").toLowerCase() !== destinationTopic) continue;
    if (!/^(?:0x)?[0-9a-f]+$/i.test(String(log.data || ""))) fail("The TRC20 transfer amount is malformed.");
    received += BigInt("0x" + String(log.data).replace(/^0x/i, ""));
  }
  if (received !== required) fail("The verified TRC20 amount sent to BIBYT does not match the submitted amount.");
  const min = confirmationsSetting(env, "TRON_MIN_CONFIRMATIONS", 20);
  return result({network:"TRC20", asset, txid:txid.toLowerCase(), address:expectedAddress, amount:expectedAmount, blockNumber:block, confirmations:latest-block+1, requiredConfirmations:min});
}

function base58Decode(value) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let number = 0n;
  for (const c of value) {
    const digit = alphabet.indexOf(c);
    if (digit < 0) fail("Invalid Solana transaction signature.");
    number = number * 58n + BigInt(digit);
  }
  const bytes = [];
  while (number > 0n) { bytes.unshift(Number(number & 255n)); number >>= 8n; }
  for (let i=0; i<value.length && value[i] === "1"; i++) bytes.unshift(0);
  return Uint8Array.from(bytes);
}

async function verifySolana({asset, txid, expectedAddress, expectedAmount, env, fetchImpl}) {
  if (base58Decode(txid).length !== 64) fail("Enter a valid Solana transaction signature.");
  const isNative = asset === "SOL";
  const mintKey = "SOLANA_" + asset + "_MINT";
  const mint = String(env[mintKey] || "").trim();
  if (!isNative && !mint) fail("Automatic Solana verification for " + asset + " requires its trusted SPL token mint to be configured by BIBYT.", 503);
  const url = String(env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com").trim();
  const [genesisHash, tx] = await Promise.all([
    rpc(url, "getGenesisHash", [], fetchImpl),
    rpc(url, "getTransaction", [txid, {encoding:"jsonParsed", commitment:"finalized", maxSupportedTransactionVersion:0}], fetchImpl)
  ]);
  if (genesisHash !== "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d") fail("The configured RPC endpoint is not connected to Solana mainnet.", 503);
  if (!tx || !tx.meta) fail("Transaction was not found or is not finalized on Solana.");
  if (!(tx.transaction?.signatures || []).includes(txid)) fail("The Solana RPC returned a different transaction signature.");
  if (tx.meta.err) fail("The Solana transaction failed on-chain.");
  const required = decimalUnits(expectedAmount, isNative ? 9 : Number(env[mintKey + "_DECIMALS"] || 6));
  if (required <= 0n) fail("Deposit amount must be greater than zero.");
  let received = 0n;
  if (isNative) {
    const keys = tx.transaction?.message?.accountKeys || [];
    const index = keys.findIndex(k => (typeof k === "string" ? k : k.pubkey) === expectedAddress);
    if (index < 0) fail("The configured receiving address is not an account in this Solana transaction.");
    const delta = BigInt(tx.meta.postBalances?.[index] || 0) - BigInt(tx.meta.preBalances?.[index] || 0);
    received = delta > 0n ? delta : 0n;
  } else {
    const before = new Map((tx.meta.preTokenBalances || []).filter(x => x.mint === mint && x.owner === expectedAddress).map(x => [x.accountIndex, BigInt(x.uiTokenAmount?.amount || "0")]));
    for (const item of (tx.meta.postTokenBalances || [])) {
      if (item.mint !== mint || item.owner !== expectedAddress) continue;
      const after = BigInt(item.uiTokenAmount?.amount || "0");
      const prior = before.get(item.accountIndex) || 0n;
      if (after > prior) received += after - prior;
    }
  }
  if (received !== required) fail("The verified Solana transfer amount to the configured BIBYT address does not match the submitted amount.");
  const slot = Number(tx.slot);
  const finalizedHeight = Number(await rpc(url, "getBlockHeight", [{commitment:"finalized"}], fetchImpl));
  const min = confirmationsSetting(env, "SOLANA_MIN_CONFIRMATIONS", 1);
  // Solana's finalized commitment is the safety threshold; slots are not contiguous block heights.
  const confirmations = 1;
  if (!Number.isSafeInteger(slot) || !Number.isSafeInteger(finalizedHeight) || finalizedHeight <= 0) fail("Solana finalization status is unavailable.", 502);
  return result({network:"SOLANA", asset, txid, address:expectedAddress, amount:expectedAmount, blockNumber:slot, confirmations, requiredConfirmations:min});
}

async function verifyXrp({txid, expectedAddress, expectedAmount, env, fetchImpl}) {
  if (!/^[0-9a-f]{64}$/i.test(txid)) fail("Enter a valid XRP Ledger transaction hash.");
  const url = String(env.XRP_RPC_URL || "https://xrplcluster.com/").trim();
  let response;
  try {
    response = await fetchImpl(url, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({method:"tx",params:[{transaction:txid, binary:false}]})});
  } catch { fail("XRP Ledger is temporarily unavailable.", 502); }
  if (!response.ok) fail("XRP Ledger is temporarily unavailable.", 502);
  const payload = await response.json().catch(() => null);
  const tx = payload?.result;
  if (!tx || tx.status === "error" || !tx.validated) fail("The XRP transaction was not found as a validated ledger transaction.");
  const returnedHash = String(tx.hash || tx.tx_json?.hash || "").toLowerCase();
  if (!returnedHash || returnedHash !== txid.toLowerCase()) fail("The XRP Ledger provider returned a different transaction hash.");
  const data = tx.tx_json || tx;
  if (data.TransactionType !== "Payment" || data.Destination !== expectedAddress) fail("This XRP transaction is not a payment to the configured BIBYT receiving address.");
  if (tx.meta?.TransactionResult !== "tesSUCCESS") fail("The XRP payment did not succeed.");
  const delivered = tx.meta?.delivered_amount ?? tx.delivered_amount ?? data.Amount;
  if (typeof delivered !== "string" || !/^\d+$/.test(delivered)) fail("Only native XRP payments are supported for this XRP receiving address.");
  const required = decimalUnits(expectedAmount, 6);
  if (BigInt(delivered) !== required || required <= 0n) fail("The verified XRP amount does not match the submitted amount.");
  const ledger = Number(tx.ledger_index);
  const latestResponse = await fetchImpl(url, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({method:"ledger",params:[{ledger_index:"validated",transactions:false,expand:false}]})});
  if (!latestResponse.ok) fail("Could not read the latest validated XRP ledger.", 502);
  const latestData = await latestResponse.json().catch(() => null);
  const latest = Number(latestData?.result?.ledger_index ?? latestData?.result?.ledger?.ledger_index);
  if (!Number.isSafeInteger(ledger) || !Number.isSafeInteger(latest) || latest < ledger) fail("XRP confirmation status is unavailable.", 502);
  const min = confirmationsSetting(env, "XRP_MIN_CONFIRMATIONS", 1);
  return result({network:"XRP_LEDGER", asset:"XRP", txid:txid.toLowerCase(), address:expectedAddress, amount:expectedAmount, blockNumber:ledger, confirmations:latest-ledger+1, requiredConfirmations:min});
}

async function verifyUtxo({asset, network, txid, expectedAddress, expectedAmount, env, fetchImpl}) {
  if (!/^[0-9a-f]{64}$/i.test(txid)) fail("Enter a valid " + asset + " transaction ID.");
  const isLtc = asset === "LTC";
  const stripTrailingSlash = value => {
    let text = String(value);
    while (text.endsWith("/")) text = text.slice(0, -1);
    return text;
  };
  const api = isLtc
    ? stripTrailingSlash(env.LTC_API_URL || "https://litecoinspace.org/api")
    : stripTrailingSlash(env.DOGE_API_URL || "https://api.blockcypher.com/v1/doge/main");
  const tx = await jsonRequest(api + (isLtc ? "/tx/" : "/txs/") + txid, {headers:{Accept:"application/json"}}, asset + " blockchain provider", fetchImpl);
  const returnedId = String(tx.txid || tx.hash || "").toLowerCase();
  if (returnedId !== txid.toLowerCase()) fail("The blockchain provider returned a different transaction ID.");
  const required = decimalUnits(expectedAmount, 8);
  if (required <= 0n) fail("Deposit amount must be greater than zero.");
  let received = 0n;
  if (isLtc) {
    for (const output of (tx.vout || [])) {
      if (String(output.scriptpubkey_address || "") !== expectedAddress) continue;
      const value = Number(output.value);
      if (!Number.isSafeInteger(value) || value < 0) fail("The Litecoin transaction contains an invalid output.");
      received += BigInt(value);
    }
  } else {
    for (const output of (tx.outputs || [])) {
      if (!(output.addresses || []).includes(expectedAddress)) continue;
      const value = Number(output.value);
      if (!Number.isSafeInteger(value) || value < 0) fail("The Dogecoin transaction contains an invalid output.");
      received += BigInt(value);
    }
  }
  if (received !== required) fail("The verified " + asset + " amount sent to BIBYT does not match the submitted amount.");
  let confirmations = Number(tx.confirmations || 0);
  let block = Number(tx.status?.block_height || tx.block_height || tx.block_height);
  if (isLtc) {
    if (tx.status?.confirmed !== true || !Number.isSafeInteger(block)) confirmations = 0;
    else {
      const tipResponse = await fetchImpl(api + "/blocks/tip/height", {headers:{Accept:"text/plain"}});
      if (!tipResponse.ok) fail("Litecoin confirmation status is unavailable.", 502);
      const tip = Number((await tipResponse.text()).trim());
      if (!Number.isSafeInteger(tip) || tip < block) fail("Litecoin confirmation status is unavailable.", 502);
      confirmations = tip - block + 1;
    }
  }
  const min = confirmationsSetting(env, asset + "_MIN_CONFIRMATIONS", 6);
  return result({network:isLtc ? "LITECOIN" : "DOGECOIN", asset, txid:txid.toLowerCase(), address:expectedAddress, amount:expectedAmount, blockNumber:Number.isSafeInteger(block) ? block : null, confirmations, requiredConfirmations:min});
}

export function supportsMultiChainDeposit(asset, network, env = {}) {
  const symbol = String(asset || "").trim().toUpperCase();
  const n = String(network || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const chain = evmNetwork(network);
  if (chain) {
    const native = chain === "ETH" ? "ETH" : chain === "BNB" ? "BNB" : "POL";
    if (symbol === native) return true;
    const key = chain + "_" + symbol + (chain === "BNB" ? "_BEP20_CONTRACT" : "_ERC20_CONTRACT");
    return /^0x[a-fA-F0-9]{40}$/.test(String(env[key] || "").trim());
  }
  if ((n.includes("TRON") || n === "TRC20") && symbol === "USDT") return Boolean(String(env.TRON_USDT_TRC20_CONTRACT || "").trim());
  if (n.includes("SOLANA") || n === "SOL") {
    if (symbol === "SOL") return true;
    return Boolean(String(env["SOLANA_" + symbol + "_MINT"] || "").trim());
  }
  if ((n.includes("XRP") || n.includes("XRPL")) && symbol === "XRP") return true;
  if ((n.includes("LITECOIN") || n === "LTC") && symbol === "LTC") return true;
  if ((n.includes("DOGE") || n.includes("DOGECOIN")) && symbol === "DOGE") return true;
  return false;
}

export async function verifyMultiChainDeposit(request) {
  const asset = String(request.asset || "").trim().toUpperCase();
  const network = String(request.network || "");
  const txid = String(request.txid || "").trim();
  const common = {asset, network, txid, expectedAddress:request.expectedAddress, expectedAmount:request.expectedAmount, env:request.env || {}, fetchImpl:request.fetchImpl || fetch};
  const chain = evmNetwork(network);
  if (chain) return verifyEvm(common);
  const n = network.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if ((n.includes("TRON") || n === "TRC20") && asset === "USDT") return verifyTron(common);
  if (n.includes("SOLANA") || n === "SOL") return verifySolana(common);
  if ((n.includes("XRP") || n.includes("XRPL")) && asset === "XRP") return verifyXrp(common);
  if ((n.includes("LITECOIN") || n === "LTC") && asset === "LTC") return verifyUtxo(common);
  if ((n.includes("DOGE") || n.includes("DOGECOIN")) && asset === "DOGE") return verifyUtxo(common);
  fail("Automatic verification is not available for this asset and network.", 409);
}
