#!/usr/bin/env node

import express from "express";
import cors from "cors";

const PORT = process.env.PORT || 3002;
const WALLET_ADDRESS = "0x742d35Cc6634C0532925a3b844Bc9e7595f2bD18";
const DEFAULT_NETWORK = "base-sepolia";
const DEFAULT_ASSET = "USDC";

// ─── Product Registry (minimal — just payment info) ──────────────
// Products are registered by service providers (e.g. MCP Discovery)
// We only store what's needed for the x402 payment flow
const products = new Map();
const receipts = new Map();
const walletBalances = new Map();

function getDefaultBalance() { return 1000; } // $10.00 in cents

function getOrCreateWallet(sessionId) {
  if (!walletBalances.has(sessionId)) {
    walletBalances.set(sessionId, getDefaultBalance());
  }
  return walletBalances.get(sessionId);
}

function generateReceiptToken(productId) {
  const nonce = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return `x402_${productId}_${nonce}`;
}

function createPaymentPayload(productId) {
  const product = products.get(productId);
  if (!product) return null;
  return {
    x402Version: 1,
    scheme: "exact",
    network: product.network || DEFAULT_NETWORK,
    asset: product.asset || DEFAULT_ASSET,
    payTo: product.payTo || WALLET_ADDRESS,
    amount: (product.priceInCents / 1000000).toFixed(6), // USDC has 6 decimals
    description: `Payment for ${productId}`,
    priceInCents: product.priceInCents,
    paymentId: `pay_${productId}_${Date.now()}`,
    resourceId: productId,
    endpoints: {
      verify: `http://localhost:${PORT}/verify`,
      resource: `http://localhost:${PORT}/resource/${productId}`,
      wallet: `http://localhost:${PORT}/wallet`,
    },
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
  };
}

const app = express();
app.use(cors());
app.use(express.json());

// ─── Health Check ─────────────────────────────────────────────────
app.get("/", (req, res) => {
  res.json({
    name: "x402-payment-server",
    version: "1.0.0",
    status: "running",
    protocol: "x402",
    description: "Generic HTTP 402 Payment Required server",
    registeredProducts: products.size,
    endpoints: {
      register: `POST http://localhost:${PORT}/register`,
      products: `http://localhost:${PORT}/products`,
      resource: `http://localhost:${PORT}/resource/:productId`,
      verify: `POST http://localhost:${PORT}/verify`,
      wallet: `http://localhost:${PORT}/wallet/:sessionId`,
    },
  });
});

// ─── Product Registration ─────────────────────────────────────────
// Service providers (like MCP Discovery) register their products here
// so the x402 server knows what to charge for
app.post("/register", (req, res) => {
  const { productId, priceInCents, payTo, network, asset } = req.body;

  if (!productId || !priceInCents) {
    return res.status(400).json({
      error: "Missing required fields: productId, priceInCents",
    });
  }

  products.set(productId, {
    productId,
    priceInCents,
    payTo: payTo || WALLET_ADDRESS,
    network: network || DEFAULT_NETWORK,
    asset: asset || DEFAULT_ASSET,
    registeredAt: new Date().toISOString(),
  });

  res.json({
    status: "registered",
    productId,
    priceInCents,
    resourceUrl: `http://localhost:${PORT}/resource/${productId}`,
  });
});

// ─── List registered products ─────────────────────────────────────
app.get("/products", (req, res) => {
  res.json({
    products: Array.from(products.values()),
    total: products.size,
  });
});

// ─── Resource endpoint (x402 protected) ───────────────────────────
// This is the core x402 endpoint:
// - With valid receipt token → return 200 (resource unlocked)
// - Without receipt token → return 402 with payment details
app.get("/resource/:productId", (req, res) => {
  const { productId } = req.params;
  const product = products.get(productId);

  if (!product) {
    return res.status(404).json({ error: "Resource not found", productId });
  }

  // Check for x402 receipt token in headers
  const receiptToken = req.headers["x-receipt"] || req.headers["x402-receipt"];

  if (receiptToken && receipts.has(receiptToken)) {
    const receipt = receipts.get(receiptToken);
    if (receipt.productId === productId) {
      // Payment verified — resource is unlocked
      return res.json({
        status: "paid",
        message: "Resource access granted",
        resourceId: productId,
        receipt: {
          token: receiptToken,
          txHash: receipt.txHash,
          paidAt: receipt.timestamp,
          amount: receipt.amount,
          network: receipt.network,
          asset: receipt.asset,
        },
      });
    } else {
      return res.status(403).json({
        error: "Receipt does not match this resource",
        requiredResource: productId,
        receiptResource: receipt.productId,
      });
    }
  }

  // No valid receipt → return 402 Payment Required
  const paymentPayload = createPaymentPayload(productId);
  res.set({
    "X-Payment": "required",
    "X-Payment-Scheme": "x402",
    "X-Payment-Version": "1",
  });
  return res.status(402).json(paymentPayload);
});

// ─── Payment Verification ─────────────────────────────────────────
// Client submits proof of payment, server validates and issues receipt
app.post("/verify", (req, res) => {
  const { productId, txHash, sessionId } = req.body;

  if (!productId || !txHash) {
    return res.status(400).json({
      error: "Missing required fields: productId, txHash",
    });
  }

  const product = products.get(productId);
  if (!product) {
    return res.status(404).json({ error: "Resource not found", productId });
  }

  // Check wallet balance for demo
  if (sessionId) {
    const balance = getOrCreateWallet(sessionId);
    if (balance < product.priceInCents) {
      return res.status(400).json({
        error: "Insufficient balance",
        balance,
        required: product.priceInCents,
        shortBy: product.priceInCents - balance,
      });
    }
    // Deduct from wallet
    walletBalances.set(sessionId, balance - product.priceInCents);
  }

  // Generate receipt token
  const receiptToken = generateReceiptToken(productId);
  receipts.set(receiptToken, {
    productId,
    txHash,
    timestamp: new Date().toISOString(),
    amount: product.priceInCents,
    network: product.network,
    asset: product.asset,
  });

  return res.json({
    status: "verified",
    receiptToken,
    resourceId: productId,
    pricePaid: product.priceInCents,
    newBalance: sessionId ? walletBalances.get(sessionId) : null,
    accessUrl: `http://localhost:${PORT}/resource/${productId}`,
    instruction: `Include header "X-Receipt: ${receiptToken}" in your next request to access the resource.`,
  });
});

// ─── Wallet Endpoints ──────────────────────────────────────────────
app.get("/wallet/:sessionId", (req, res) => {
  const { sessionId } = req.params;
  const balance = getOrCreateWallet(sessionId);
  res.json({
    sessionId,
    balance,
    balanceUSD: `$${(balance / 100).toFixed(2)}`,
    currency: DEFAULT_ASSET,
    network: DEFAULT_NETWORK,
  });
});

app.post("/wallet/:sessionId/reset", (req, res) => {
  const { sessionId } = req.params;
  walletBalances.set(sessionId, getDefaultBalance());
  res.json({
    sessionId,
    balance: getDefaultBalance(),
    balanceUSD: `$${(getDefaultBalance() / 100).toFixed(2)}`,
    message: "Wallet reset to default balance",
  });
});

// ─── Payment History ───────────────────────────────────────────────
app.get("/history/:sessionId", (req, res) => {
  const { sessionId } = req.params;
  const userReceipts = [];
  for (const [token, receipt] of receipts) {
    userReceipts.push({ receiptToken: token, ...receipt });
  }
  res.json({
    sessionId,
    payments: userReceipts,
    totalPayments: userReceipts.length,
  });
});

// ─── Start Server ─────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n💰 x402 Payment Server`);
  console.log(`   Port:       ${PORT}`);
  console.log(`   HTTP:       http://localhost:${PORT}`);
  console.log(`   Register:   POST http://localhost:${PORT}/register`);
  console.log(`   Products:   http://localhost:${PORT}/products`);
  console.log(`   Resource:   http://localhost:${PORT}/resource/:id (402 protected)`);
  console.log(`   Verify:     POST http://localhost:${PORT}/verify`);
  console.log(`   Wallet:     http://localhost:${PORT}/wallet/:sessionId`);
  console.log(`   Network:    ${DEFAULT_NETWORK}`);
  console.log(`   Asset:      ${DEFAULT_ASSET}`);
  console.log(`   Pay To:     ${WALLET_ADDRESS}\n`);
});