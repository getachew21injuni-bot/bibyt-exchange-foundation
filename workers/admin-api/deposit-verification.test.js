import test from "node:test";
import assert from "node:assert/strict";
import { verifyUsdtTrc20Deposit } from "./deposit-verification.js";

const address = "TXLAQ63Xg1NAzckPwKHvzw7CSEmLMEqcdj";
const txid = "a".repeat(64);
const destinationTopic = "000000000000000000000000ea51342dabbb928ae1e576bd39eff8aaf070a8c6";
const transferLog = {
  address: "41ea51342dabbb928ae1e576bd39eff8aaf070a8c6",
  topics: ["ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", "0000000000000000000000000000000000000000000000000000000000000000", destinationTopic],
  data: "00000000000000000000000000000000000000000000000000000000000f4240"
};
function mockFetch(headHeight = 119, logs = [transferLog], returnedTxid = txid) {
  return async (url) => {
    if (String(url).endsWith("/wallet/gettransactioninfobyid")) {
      return new Response(JSON.stringify({
        id: returnedTxid,
        blockNumber: 100,
        receipt: { result: "SUCCESS" },
        log: logs
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (String(url).endsWith("/wallet/getnowblock")) {
      return new Response(JSON.stringify({
        block_header: { raw_data: { number: headHeight } }
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    throw new Error("Unexpected TRON endpoint: " + url);
  };
}

test("verifies an exact successful USDT TRC20 transfer after 20 confirmations", async () => {
  const result = await verifyUsdtTrc20Deposit({
    txid, expectedAddress: address, expectedAmount: "1.000000",
    tokenContract: address, minConfirmations: 20, fetchImpl: mockFetch()
  });
  assert.equal(result.verified, true);
  assert.equal(result.confirmations, 20);
  assert.equal(result.amount, "1.000000");
});

test("keeps a valid transfer pending below the confirmation threshold", async () => {
  const result = await verifyUsdtTrc20Deposit({
    txid, expectedAddress: address, expectedAmount: "1",
    tokenContract: address, minConfirmations: 20, fetchImpl: mockFetch(118)
  });
  assert.equal(result.verified, false);
  assert.equal(result.status, "confirming");
});

test("rejects an amount that does not match the on-chain transfer", async () => {
  await assert.rejects(() => verifyUsdtTrc20Deposit({
    txid, expectedAddress: address, expectedAmount: "2",
    tokenContract: address, minConfirmations: 20, fetchImpl: mockFetch()
  }), /does not match/);
});

test("rejects more than six USDT decimal places", async () => {
  await assert.rejects(() => verifyUsdtTrc20Deposit({
    txid, expectedAddress: address, expectedAmount: "1.0000001",
    tokenContract: address, minConfirmations: 20, fetchImpl: mockFetch()
  }), /too many decimal places/);
});


test("rejects a provider response for a different transaction ID", async () => {
  await assert.rejects(() => verifyUsdtTrc20Deposit({
    txid, expectedAddress: address, expectedAmount: "1",
    tokenContract: address, minConfirmations: 20,
    fetchImpl: mockFetch(119, [transferLog], "b".repeat(64))
  }), /different transaction ID/);
});


test("sums multiple USDT transfers to the shared address in one transaction", async () => {
  const secondTransfer = { ...transferLog, data: "00000000000000000000000000000000000000000000000000000000000f4240" };
  const result = await verifyUsdtTrc20Deposit({
    txid, expectedAddress: address, expectedAmount: "2",
    tokenContract: address, minConfirmations: 20,
    fetchImpl: mockFetch(119, [transferLog, secondTransfer])
  });
  assert.equal(result.verified, true);
});

test("rejects a matching individual transfer when total transaction amount differs", async () => {
  const secondTransfer = { ...transferLog, data: "00000000000000000000000000000000000000000000000000000000000f4240" };
  await assert.rejects(() => verifyUsdtTrc20Deposit({
    txid, expectedAddress: address, expectedAmount: "1",
    tokenContract: address, minConfirmations: 20,
    fetchImpl: mockFetch(119, [transferLog, secondTransfer])
  }), /total verified on-chain USDT transfer amount/);
});
