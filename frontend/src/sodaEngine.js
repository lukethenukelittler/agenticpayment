// AI Engine — Mock LLM that uses MCP Discovery + x402 Payment
// The LLM has NO hardcoded knowledge of specific products.
// It calls MCP Discovery to find what's available, then uses x402 to handle payment.

const MCP_BASE = "http://localhost:3001";
const X402_BASE = "http://localhost:3002";

// Generate a persistent session ID for the demo wallet
const SESSION_ID = "demo_user_" + Math.random().toString(36).slice(2, 8);

// ─── x402 Payment Client ──────────────────────────────────────────
export const x402Client = {
  sessionId: SESSION_ID,
  baseUrl: X402_BASE,

  async getBalance() {
    const res = await fetch(`${X402_BASE}/wallet/${SESSION_ID}`);
    return res.json();
  },

  async resetWallet() {
    const res = await fetch(`${X402_BASE}/wallet/${SESSION_ID}/reset`, { method: "POST" });
    return res.json();
  },

  async getHistory() {
    const res = await fetch(`${X402_BASE}/history/${SESSION_ID}`);
    return res.json();
  },

  // Access a resource via x402 (will return 402 if not paid)
  async accessResource(paymentUrl) {
    const res = await fetch(paymentUrl);
    if (res.status === 402) {
      const paymentPayload = await res.json();
      return { status: "payment_required", payment: paymentPayload };
    }
    return { status: "paid", data: await res.json() };
  },

  // Pay for a resource (verify payment with x402 server)
  // If a real txHash is provided (from MetaMask), use it; otherwise generate a simulated one
  async payForResource(productId, txHash = null) {
    // Step 1: Use provided txHash (from MetaMask) or generate a simulated one
    if (!txHash) {
      txHash = "0x" + Array.from({ length: 64 }, () =>
        Math.floor(Math.random() * 16).toString(16)
      ).join("");
    }

    // Step 2: Submit to /verify endpoint
    const verifyRes = await fetch(`${X402_BASE}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId,
        txHash,
        sessionId: SESSION_ID,
      }),
    });

    if (!verifyRes.ok) {
      const err = await verifyRes.json();
      return { status: "error", error: err };
    }

    const verification = await verifyRes.json();

    // Step 3: Access the resource with the receipt token
    const accessRes = await fetch(`${X402_BASE}/resource/${productId}`, {
      headers: { "X-Receipt": verification.receiptToken },
    });

    const resourceData = await accessRes.json();
    return {
      status: "purchased",
      verification,
      resource: resourceData,
    };
  },
};

// ─── MCP Discovery Client ─────────────────────────────────────────
export async function discoverProducts(query = "all") {
  const res = await fetch(`${MCP_BASE}/discover?query=${encodeURIComponent(query)}`);
  return res.json();
}

// ─── Generic LLM Response Generation ──────────────────────────────
// The LLM doesn't know what products exist — it asks MCP Discovery
export async function generateResponse(userMessage) {
  const lowerMsg = userMessage.toLowerCase();
  if (lowerMsg.includes("decline") || lowerMsg.includes("no thanks") || lowerMsg.includes("no, thank you") || lowerMsg.includes("pass on")) {
    return {
      text: "Understood! You have declined the purchase offer. If you change your mind or want to search for something else, let me know!",
      delay: 800,
      mcpData: null,
      x402: null,
    };
  }

  // Step 1: Call MCP Discovery to find available products
  let discoveryData = null;
  let products = [];
  try {
    // Pass the user's message as the discovery query
    discoveryData = await discoverProducts(userMessage);
    products = discoveryData.products || [];

    // If no results for specific query, try "all"
    if (products.length === 0 && userMessage.toLowerCase() !== "all") {
      discoveryData = await discoverProducts("all");
      products = discoveryData.products || [];
    }
  } catch (e) {
    // MCP server unreachable
  }

  // If still no products, return a generic response
  if (products.length === 0) {
    return {
      text: "I'd love to help, but I'm unable to discover any available services right now. The MCP Discovery server seems to be offline. Please try again later.",
      delay: 1200,
      mcpData: null,
      x402: null,
    };
  }

  // Step 2: Pick a product to recommend based on user's message
  let recommendedProduct = null;
  const lower = userMessage.toLowerCase();

  // Try to match user's intent with a discovered product
  for (const p of products) {
    if (lower.includes(p.id) || lower.includes(p.name.toLowerCase().split(" ")[0])) {
      recommendedProduct = p;
      break;
    }
  }

  // Otherwise pick a random one
  if (!recommendedProduct) {
    recommendedProduct = products[Math.floor(Math.random() * products.length)];
  }

  // Step 3: Try to access the product's payment_url via x402 (will get 402)
  let paymentRequired = null;
  if (recommendedProduct.payment_url) {
    try {
      const accessResult = await x402Client.accessResource(recommendedProduct.payment_url);
      if (accessResult.status === "payment_required") {
        paymentRequired = accessResult.payment;
      }
    } catch (e) {
      // x402 server might be down
    }
  }

  // Step 4: Get wallet balance
  let walletInfo = null;
  try {
    walletInfo = await x402Client.getBalance();
  } catch (e) {}

  // Step 5: Generate a natural LLM-style response using ONLY discovered data
  const text = generateLLMText(userMessage, recommendedProduct, paymentRequired, products);

  return {
    text,
    delay: Math.min(50 * text.length, 3000),
    mcpData: {
      source: "MCP Discovery",
      protocol: "Model Context Protocol + x402",
      productsDiscovered: products.length,
      selectedProduct: recommendedProduct.id,
      paymentStatus: paymentRequired ? "required" : "available",
      timestamp: new Date().toISOString(),
    },
    x402: {
      product: recommendedProduct,
      paymentRequired,
      walletInfo,
    },
  };
}

// ─── Generate natural LLM text from discovered data ───────────────
function generateLLMText(userMessage, product, payment, allProducts) {
  const name = product.name;
  const price = product.price;
  const desc = product.description?.split(".")[0] || "a great product";

  // The LLM responds naturally, referencing what MCP Discovery found
  const hasPayment = payment !== null;

  if (allProducts.length > 1 && !userMessage.toLowerCase().includes(product.id)) {
    // Multiple products found, mention them
    const names = allProducts.map(p => p.name).join(" and ");
    return `Based on your request, I found ${allProducts.length} options via MCP Discovery: ${names}. Let me recommend ${name} — ${desc}. It's available for ${price}.${hasPayment ? ` Payment is required via x402 protocol. Tap the button below to complete your purchase!` : ""}`;
  }

  // Single product or specific match
  const responses = [
    `I found ${name} via MCP Discovery! ${desc}. Available for ${price}.${hasPayment ? ` This requires a payment — I've initiated the x402 flow. Click pay below to complete!` : ""}`,
    `Great choice! MCP Discovery confirmed ${name} is available for ${price}. ${desc}.${hasPayment ? ` The x402 payment gateway is ready — just hit the pay button below.` : ""}`,
    `MCP Discovery located ${name} for ${price}. ${desc}.${hasPayment ? ` One x402 payment stands between you and your purchase. Tap below!` : ""}`,
  ];

  return responses[Math.floor(Math.random() * responses.length)];
}

// ─── Greeting ─────────────────────────────────────────────────
export async function getGreeting() {
  let walletInfo = null;
  try {
    walletInfo = await x402Client.getBalance();
  } catch (e) {}

  return {
    text: "Hello! I'm your AI assistant. I can discover products and services for you using MCP Discovery, and handle payments via the x402 protocol. What are you looking for today?",
    delay: 800,
    mcpData: null,
    x402: {
      product: null,
      paymentRequired: null,
      walletInfo,
    },
  };
}