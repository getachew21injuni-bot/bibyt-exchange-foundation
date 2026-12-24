import test from "node:test";
import assert from "node:assert/strict";
import { canonicalDepositNetwork, supportsMultiChainDeposit, verifyMultiChainDeposit } from "./multichain-deposit-verification.js";

const TX = "0x" + "a".repeat(64);
const ADDRESS = "0x" + "1".repeat(40);
const CONTRACT = "0x" + "2".repeat(40);
const TOPIC_TO = "0x" + "0".repeat(24) + ADDRESS.slice(2);
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const json = value => new Response(JSON.stringify(value), {status:200,headers:{"Content-Type":"application/json"}});

test("ERC20 verification is unavailable until BIBYT configures the trusted token contract", () => {
  assert.equal(supportsMultiChainDeposit("USDT", "Ethereum ERC20", {}), false);
  assert.equal(supportsMultiChainDeposit("USDT", "Ethereum ERC20", {ETH_USDT_ERC20_CONTRACT:CONTRACT}), true);
});

test("verifies an exact ERC20 transfer to the configured receiving address", async () => {
  const env = {ETH_USDT_ERC20_CONTRACT:CONTRACT, ETH_USDT_DECIMALS:"6", ETH_MIN_CONFIRMATIONS:"12"};
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body);
    if (body.method === "eth_chainId") return json({result:"0x1"});
    if (body.method === "eth_getTransactionReceipt") return json({result:{
      transactionHash:TX, status:"0x1", blockNumber:"0x64",
      logs:[{address:CONTRACT,topics:[TRANSFER,"0x"+"0".repeat(64),TOPIC_TO],data:"0x1312d0"}]
    }});
    if (body.method === "eth_getTransactionByHash") return json({result:{to:ADDRESS,value:"0x0"}});
    if (body.method === "eth_blockNumber") return json({result:"0x70"});
    throw new Error("Unexpected RPC method " + body.method);
  };
  const result = await verifyMultiChainDeposit({
    asset:"USDT",network:"Ethereum ERC20",txid:TX,expectedAddress:ADDRESS,
    expectedAmount:"1.25",env,fetchImpl
  });
  assert.equal(result.status,"verified");
  assert.equal(result.confirmations,13);
  assert.equal(result.requiredConfirmations,12);
});

test("rejects an ERC20 transfer when the received amount does not match", async () => {
  const env = {ETH_USDT_ERC20_CONTRACT:CONTRACT, ETH_USDT_DECIMALS:"6"};
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body);
    if (body.method === "eth_chainId") return json({result:"0x1"});
    if (body.method === "eth_getTransactionReceipt") return json({result:{
      transactionHash:TX,status:"0x1",blockNumber:"0x64",
      logs:[{address:CONTRACT,topics:[TRANSFER,"0x"+"0".repeat(64),TOPIC_TO],data:"0x0f4240"}]
    }});
    if (body.method === "eth_getTransactionByHash") return json({result:{to:ADDRESS,value:"0x0"}});
    return json({result:"0x70"});
  };
  await assert.rejects(() => verifyMultiChainDeposit({
    asset:"USDT",network:"Ethereum ERC20",txid:TX,expectedAddress:ADDRESS,
    expectedAmount:"1.25",env,fetchImpl
  }), /does not match/);
});

test("rejects an unconfigured BEP20 token instead of accepting an arbitrary token", async () => {
  assert.equal(supportsMultiChainDeposit("USDT","BNB BEP20",{}),false);
  await assert.rejects(() => verifyMultiChainDeposit({
    asset:"USDT",network:"BNB BEP20",txid:TX,expectedAddress:ADDRESS,
    expectedAmount:"1",env:{},fetchImpl:async()=>{throw new Error("must not call RPC");}
  }), /token contract must be configured/);
});

test("verifies XRP only after a validated successful payment to BIBYT", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) return json({result:{
      validated:true,hash:"b".repeat(64),ledger_index:500,tx_json:{TransactionType:"Payment",Destination:"rBIBYT",Amount:"1000000"},
      meta:{TransactionResult:"tesSUCCESS",delivered_amount:"1000000"}
    }});
    return json({result:{ledger:{ledger_index:505}}});
  };
  const result = await verifyMultiChainDeposit({
    asset:"XRP",network:"XRP",txid:"b".repeat(64),expectedAddress:"rBIBYT",
    expectedAmount:"1",env:{XRP_MIN_CONFIRMATIONS:"3"},fetchImpl
  });
  assert.equal(result.status,"verified");
  assert.equal(result.confirmations,6);
});

test("verifies Litecoin exact output and confirmation depth", async () => {
  const txid = "c".repeat(64);
  const fetchImpl = async url => {
    if (url.endsWith("/tx/" + txid)) return json({
      txid,vout:[{scriptpubkey_address:"ltc1bibyt",value:250000000}],
      status:{confirmed:true,block_height:100}
    });
    if (url.endsWith("/blocks/tip/height")) return new Response("105",{status:200});
    throw new Error("Unexpected URL " + url);
  };
  const result = await verifyMultiChainDeposit({
    asset:"LTC",network:"Litecoin",txid,expectedAddress:"ltc1bibyt",
    expectedAmount:"2.5",env:{LTC_MIN_CONFIRMATIONS:"6"},fetchImpl
  });
  assert.equal(result.status,"verified");
  assert.equal(result.confirmations,6);
});

test("verifies Dogecoin exact output and confirmation depth", async () => {
  const txid = "d".repeat(64);
  const fetchImpl = async () => json({
    hash:txid,confirmations:8,block_height:250,
    outputs:[{addresses:["DogeBIBYT"],value:500000000}]
  });
  const result = await verifyMultiChainDeposit({
    asset:"DOGE",network:"Dogecoin",txid,expectedAddress:"DogeBIBYT",
    expectedAmount:"5",env:{DOGE_MIN_CONFIRMATIONS:"6"},fetchImpl
  });
  assert.equal(result.status,"verified");
  assert.equal(result.confirmations,8);
});

test("verifies a finalized native SOL transfer on Solana mainnet", async () => {
  const signature = "1".repeat(64);
  const genesis = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body);
    if (body.method === "getGenesisHash") return json({result:genesis});
    if (body.method === "getTransaction") return json({result:{
      slot:123,meta:{err:null,preBalances:[1000000000],postBalances:[2000000000]},
      transaction:{signatures:[signature],message:{accountKeys:["SolanaBIBYTAddress"]}}
    }});
    if (body.method === "getBlockHeight") return json({result:999});
    throw new Error("Unexpected Solana RPC method " + body.method);
  };
  const result = await verifyMultiChainDeposit({
    asset:"SOL",network:"Solana",txid:signature,expectedAddress:"SolanaBIBYTAddress",
    expectedAmount:"1",env:{SOLANA_MIN_CONFIRMATIONS:"1"},fetchImpl
  });
  assert.equal(result.status,"verified");
  assert.equal(result.network,"SOLANA");
});

test("verifies a BEP20 token transfer on BNB Smart Chain mainnet", async () => {
  const env = {BNB_USDT_BEP20_CONTRACT:CONTRACT, BNB_USDT_DECIMALS:"18", BNB_MIN_CONFIRMATIONS:"1"};
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body);
    if (body.method === "eth_chainId") return json({result:"0x38"});
    if (body.method === "eth_getTransactionReceipt") return json({result:{
      transactionHash:TX,status:"0x1",blockNumber:"0x64",
      logs:[{address:CONTRACT,topics:[TRANSFER,"0x"+"0".repeat(64),TOPIC_TO],data:"0xde0b6b3a7640000"}]
    }});
    if (body.method === "eth_getTransactionByHash") return json({result:{to:CONTRACT,value:"0x0"}});
    if (body.method === "eth_blockNumber") return json({result:"0x64"});
    throw new Error("Unexpected RPC method " + body.method);
  };
  const result = await verifyMultiChainDeposit({
    asset:"USDT",network:"BNB BEP20",txid:TX,expectedAddress:ADDRESS,
    expectedAmount:"1",env,fetchImpl
  });
  assert.equal(result.status,"verified");
  assert.equal(result.network,"BNB_SMART_CHAIN");
});

test("verifies an SPL token transfer only for the configured Solana mint", async () => {
  const signature = "1".repeat(64);
  const mint = "TrustedUSDTMint";
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body);
    if (body.method === "getGenesisHash") return json({result:"5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d"});
    if (body.method === "getTransaction") return json({result:{
      slot:321,meta:{err:null,preTokenBalances:[],postTokenBalances:[
        {accountIndex:2,mint,owner:"SolanaBIBYTAddress",uiTokenAmount:{amount:"1000000",decimals:6}}
      ]},
      transaction:{signatures:[signature],message:{accountKeys:[]}}
    }});
    if (body.method === "getBlockHeight") return json({result:1000});
    throw new Error("Unexpected Solana RPC method " + body.method);
  };
  const env = {SOLANA_USDT_MINT:mint,SOLANA_USDT_MINT_DECIMALS:"6"};
  assert.equal(supportsMultiChainDeposit("USDT","Solana",env),true);
  const result = await verifyMultiChainDeposit({
    asset:"USDT",network:"Solana",txid:signature,expectedAddress:"SolanaBIBYTAddress",
    expectedAmount:"1",env,fetchImpl
  });
  assert.equal(result.status,"verified");
});


test("Polygon USDT is unavailable until its trusted token contract is configured", () => {
  assert.equal(supportsMultiChainDeposit("USDT", "Polygon POS", {}), false);
  assert.equal(supportsMultiChainDeposit("USDT", "Polygon POS", {POLYGON_USDT_ERC20_CONTRACT:CONTRACT}), true);
});

test("verifies an exact Polygon ERC20 transfer on Polygon PoS mainnet", async () => {
  const env = {POLYGON_USDT_ERC20_CONTRACT:CONTRACT, POLYGON_USDT_DECIMALS:"6", POLYGON_MIN_CONFIRMATIONS:"128"};
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body);
    if (body.method === "eth_chainId") return json({result:"0x89"});
    if (body.method === "eth_getTransactionReceipt") return json({result:{
      transactionHash:TX,status:"0x1",blockNumber:"0x100",
      logs:[{address:CONTRACT,topics:[TRANSFER,"0x"+"0".repeat(64),TOPIC_TO],data:"0x"+(1000000n).toString(16)}]
    }});
    if (body.method === "eth_getTransactionByHash") return json({result:{to:CONTRACT,value:"0x0"}});
    if (body.method === "eth_blockNumber") return json({result:"0x17f"});
    throw new Error("Unexpected RPC method " + body.method);
  };
  const result = await verifyMultiChainDeposit({
    asset:"USDT",network:"Polygon POS",txid:TX,expectedAddress:ADDRESS,
    expectedAmount:"1",env,fetchImpl
  });
  assert.equal(result.status,"verified");
  assert.equal(result.network,"POLYGON");
  assert.equal(result.confirmations,128);
});


test("Polygon native deposits use POL and do not advertise obsolete MATIC", () => {
  assert.equal(supportsMultiChainDeposit("POL", "Polygon POS", {}), true);
  assert.equal(supportsMultiChainDeposit("MATIC", "Polygon POS", {}), false);
});

test("verifies a native POL transfer on Polygon PoS mainnet", async () => {
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body);
    if (body.method === "eth_chainId") return json({result:"0x89"});
    if (body.method === "eth_getTransactionReceipt") return json({result:{
      transactionHash:TX,status:"0x1",blockNumber:"0x100",logs:[]
    }});
    if (body.method === "eth_getTransactionByHash") return json({result:{
      to:ADDRESS,value:"0xde0b6b3a7640000"
    }});
    if (body.method === "eth_blockNumber") return json({result:"0x17f"});
    throw new Error("Unexpected RPC method " + body.method);
  };
  const result = await verifyMultiChainDeposit({
    asset:"POL",network:"Polygon POS",txid:TX,expectedAddress:ADDRESS,
    expectedAmount:"1",env:{POLYGON_MIN_CONFIRMATIONS:"128"},fetchImpl
  });
  assert.equal(result.status,"verified");
  assert.equal(result.network,"POLYGON");
  assert.equal(result.confirmations,128);
  assert.equal(result.requiredConfirmations,128);
});


test("TRC20 support requires BIBYT's configured USDT contract", () => {
  assert.equal(supportsMultiChainDeposit("USDT", "TRC20", {}), false);
  assert.equal(supportsMultiChainDeposit("USDT", "TRC20", {TRON_USDT_TRC20_CONTRACT:"41"+"2".repeat(40)}), true);
  assert.equal(supportsMultiChainDeposit("BTC", "TRC20", {TRON_USDT_TRC20_CONTRACT:"41"+"2".repeat(40)}), false);
});

test("verifies an exact successful TRC20 transfer to the configured BIBYT address", async () => {
  const destination = "41" + "1".repeat(40);
  const contract = "41" + "2".repeat(40);
  const txid = "e".repeat(64);
  const topicTo = "0".repeat(24) + destination.slice(2);
  const env = {TRON_USDT_TRC20_CONTRACT:contract,TRON_USDT_DECIMALS:"6",TRON_MIN_CONFIRMATIONS:"20"};
  const fetchImpl = async (url, options) => {
    const body = JSON.parse(options.body);
    if (url.endsWith("/wallet/gettransactioninfobyid")) return json({
      id:txid,blockNumber:100,receipt:{result:"SUCCESS"},
      log:[{address:contract,topics:[TRANSFER,"0"+"0".repeat(64),topicTo],data:"1312d0"}]
    });
    if (url.endsWith("/wallet/gettransactionbyid")) return json({txID:txid,raw_data:{contract:[]}});
    if (url.endsWith("/wallet/getnowblock")) return json({block_header:{raw_data:{number:119}}});
    throw new Error("Unexpected Tron RPC request " + url);
  };
  const verified = await verifyMultiChainDeposit({
    asset:"USDT",network:"TRC20",txid,expectedAddress:destination,
    expectedAmount:"1.25",env,fetchImpl
  });
  assert.equal(verified.status,"verified");
  assert.equal(verified.network,"TRC20");
  assert.equal(verified.confirmations,20);
  assert.equal(verified.requiredConfirmations,20);
});

test("rejects a TRC20 transfer when the received amount is wrong", async () => {
  const destination = "41" + "1".repeat(40);
  const contract = "41" + "2".repeat(40);
  const txid = "f".repeat(64);
  const env = {TRON_USDT_TRC20_CONTRACT:contract,TRON_USDT_DECIMALS:"6"};
  const fetchImpl = async url => {
    if (url.endsWith("/wallet/gettransactioninfobyid")) return json({
      id:txid,blockNumber:100,receipt:{result:"SUCCESS"},
      log:[{address:contract,topics:[TRANSFER,"0".repeat(64),"0".repeat(24)+destination.slice(2)],data:"0f4240"}]
    });
    if (url.endsWith("/wallet/gettransactionbyid")) return json({txID:txid});
    return json({block_header:{raw_data:{number:130}}});
  };
  await assert.rejects(() => verifyMultiChainDeposit({
    asset:"USDT",network:"TRC20",txid,expectedAddress:destination,
    expectedAmount:"1.25",env,fetchImpl
  }), /does not match/);
});

test("rejects a failed Tron transaction before inspecting transfer logs", async () => {
  const txid = "9".repeat(64);
  const env = {TRON_USDT_TRC20_CONTRACT:"41"+"2".repeat(40)};
  const fetchImpl = async url => {
    if (url.endsWith("/wallet/gettransactioninfobyid")) return json({id:txid,blockNumber:100,receipt:{result:"REVERT"}});
    if (url.endsWith("/wallet/gettransactionbyid")) return json({txID:txid});
    return json({block_header:{raw_data:{number:150}}});
  };
  await assert.rejects(() => verifyMultiChainDeposit({
    asset:"USDT",network:"TRC20",txid,expectedAddress:"41"+"1".repeat(40),
    expectedAmount:"1",env,fetchImpl
  }), /did not succeed/);
});


test("Polygon chain name takes priority over the generic ERC20 label", async () => {
  const env = {POLYGON_USDT_ERC20_CONTRACT:CONTRACT, POLYGON_USDT_DECIMALS:"6", POLYGON_MIN_CONFIRMATIONS:"1"};
  assert.equal(supportsMultiChainDeposit("USDT", "Polygon (ERC20)", env), true);
  assert.equal(canonicalDepositNetwork("Polygon (ERC20)"), "POLYGON");
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body);
    if (body.method === "eth_chainId") return json({result:"0x89"});
    if (body.method === "eth_getTransactionReceipt") return json({result:{
      transactionHash:TX,status:"0x1",blockNumber:"0x100",
      logs:[{address:CONTRACT,topics:[TRANSFER,"0x"+"0".repeat(64),TOPIC_TO],data:"0xf4240"}]
    }});
    if (body.method === "eth_getTransactionByHash") return json({result:{to:CONTRACT,value:"0x0"}});
    if (body.method === "eth_blockNumber") return json({result:"0x100"});
    throw new Error("Unexpected RPC method " + body.method);
  };
  const result = await verifyMultiChainDeposit({
    asset:"USDT",network:"Polygon (ERC20)",txid:TX,expectedAddress:ADDRESS,
    expectedAmount:"1",env,fetchImpl
  });
  assert.equal(result.status,"verified");
  assert.equal(result.network,"POLYGON");
});

test("canonical deposit network keys collapse alternate labels for the same chain", () => {
  assert.equal(canonicalDepositNetwork("Ethereum (ERC20)"), "ETHEREUM");
  assert.equal(canonicalDepositNetwork("ETH"), "ETHEREUM");
  assert.equal(canonicalDepositNetwork("ERC20"), "ETHEREUM");
  assert.equal(canonicalDepositNetwork("BNB Smart Chain (BEP20)"), "BNB_SMART_CHAIN");
  assert.equal(canonicalDepositNetwork("BSC"), "BNB_SMART_CHAIN");
  assert.equal(canonicalDepositNetwork("Polygon PoS"), "POLYGON");
  assert.equal(canonicalDepositNetwork("Polygon"), "POLYGON");
  assert.equal(canonicalDepositNetwork("Tron (TRC20)"), "TRON");
  assert.equal(canonicalDepositNetwork("TRC20"), "TRON");
  assert.equal(canonicalDepositNetwork("Solana"), "SOLANA");
  assert.equal(canonicalDepositNetwork("SOL"), "SOLANA");
  assert.equal(canonicalDepositNetwork("Bitcoin Mainnet"), "BITCOIN");
  assert.equal(canonicalDepositNetwork("BTC"), "BITCOIN");
});
