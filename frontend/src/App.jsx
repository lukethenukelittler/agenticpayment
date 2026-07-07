import { useState, useEffect, useRef, useCallback } from "react";
import { generateResponse, getGreeting, x402Client } from "./sodaEngine";
import {
  isMetaMaskInstalled,
  connectMetaMask,
  getConnectedAccounts,
  sendEthTransaction,
  registerMetaMaskCallbacks,
} from "./metamask";
import "./App.css";

// Typing indicator dots animation
function TypingDots() {
  return (
    <div className="typing-dots">
      <span className="dot" />
      <span className="dot" />
      <span className="dot" />
    </div>
  );
}

// MCP Discovery panel component
function MCPPanel({ mcpData, visible }) {
  if (!visible || !mcpData) return null;

  return (
    <div className="mcp-panel">
      <div className="mcp-header">
        <div className="mcp-logo">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 6v6l4 2" />
          </svg>
        </div>
        <span className="mcp-title">MCP Discovery</span>
        <span className="mcp-status active">active</span>
      </div>
      <div className="mcp-body">
        <div className="mcp-row">
          <span className="mcp-label">Source</span>
          <span className="mcp-value">{mcpData.source}</span>
        </div>
        <div className="mcp-row">
          <span className="mcp-label">Protocol</span>
          <span className="mcp-value">{mcpData.protocol}</span>
        </div>
        <div className="mcp-row">
          <span className="mcp-label">Products Found</span>
          <span className="mcp-value">{mcpData.productsDiscovered}</span>
        </div>
        <div className="mcp-row">
          <span className="mcp-label">Selected</span>
          <span className="mcp-value">{mcpData.selectedProduct}</span>
        </div>
        <div className="mcp-row">
          <span className="mcp-label">Payment</span>
          <span className={`mcp-value ${mcpData.paymentStatus === "required" ? "sentiment-resistant" : "sentiment-alreadyWantsSoda"}`}>
            {mcpData.paymentStatus}
          </span>
        </div>
        <div className="mcp-row">
          <span className="mcp-label">Timestamp</span>
          <span className="mcp-value">{new Date(mcpData.timestamp).toLocaleTimeString()}</span>
        </div>
      </div>
    </div>
  );
}

// x402 Wallet Panel
function WalletPanel({ walletInfo, onReset }) {
  if (!walletInfo) return null;

  return (
    <div className="wallet-panel">
      <div className="wallet-header">
        <span className="wallet-icon">💰</span>
        <span className="wallet-title">x402 Wallet</span>
      </div>
      <div className="wallet-body">
        <div className="wallet-balance-row">
          <span className="wallet-label">Balance</span>
          <span className="wallet-balance-value">{walletInfo.balanceUSD}</span>
        </div>
        <div className="wallet-detail-row">
          <span className="wallet-label">Currency</span>
          <span className="wallet-detail-value">{walletInfo.currency}</span>
        </div>
        <div className="wallet-detail-row">
          <span className="wallet-label">Network</span>
          <span className="wallet-detail-value">{walletInfo.network}</span>
        </div>
        <div className="wallet-detail-row">
          <span className="wallet-label">Session</span>
          <span className="wallet-detail-value wallet-session">{walletInfo.sessionId}</span>
        </div>
        <button className="wallet-reset-btn" onClick={onReset}>
          Reset Wallet
        </button>
      </div>
    </div>
  );
}

// MetaMask Wallet Panel
function MetaMaskPanel({ metamaskAccount, onConnect, onDisconnect, isConnecting }) {
  const installed = isMetaMaskInstalled();

  if (!installed) {
    return (
      <div className="metamask-panel">
        <div className="metamask-header">
          <span className="metamask-icon">🦊</span>
          <span className="metamask-title">MetaMask</span>
        </div>
        <div className="metamask-body">
          <p className="metamask-not-installed">MetaMask not detected</p>
          <a
            className="metamask-install-btn"
            href="https://metamask.io/download/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Install MetaMask
          </a>
        </div>
      </div>
    );
  }

  if (!metamaskAccount) {
    return (
      <div className="metamask-panel">
        <div className="metamask-header">
          <span className="metamask-icon">🦊</span>
          <span className="metamask-title">MetaMask</span>
          <span className="metamask-status disconnected">disconnected</span>
        </div>
        <div className="metamask-body">
          <button
            className="metamask-connect-btn"
            onClick={onConnect}
            disabled={isConnecting}
          >
            {isConnecting ? (
              <>
                <span className="pay-spinner" /> Connecting…
              </>
            ) : (
              "🦊 Connect MetaMask"
            )}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="metamask-panel connected">
      <div className="metamask-header">
        <span className="metamask-icon">🦊</span>
        <span className="metamask-title">MetaMask</span>
        <span className="metamask-status connected-status">connected</span>
      </div>
      <div className="metamask-body">
        <div className="metamask-detail-row">
          <span className="metamask-label">Address</span>
          <span className="metamask-value metamask-address">
            {metamaskAccount.address.slice(0, 6)}…{metamaskAccount.address.slice(-4)}
          </span>
        </div>
        <div className="metamask-detail-row">
          <span className="metamask-label">Network</span>
          <span className="metamask-value">{metamaskAccount.chainName}</span>
        </div>
        <button className="metamask-disconnect-btn" onClick={onDisconnect}>
          Disconnect
        </button>
      </div>
    </div>
  );
}

// Payment Card (shown below assistant messages when payment is required)
function PaymentCard({ x402Data, onPay, isPaying, isPurchased, purchasedData, metamaskAccount, isDeclined, onDecline }) {
  if (!x402Data || !x402Data.product) return null;

  const { product, paymentRequired, walletInfo } = x402Data;
  const metaMaskConnected = !!metamaskAccount;

  if (isDeclined) {
    return (
      <div className="payment-card declined">
        <div className="payment-card-header declined-header">
          <span className="payment-status-icon">❌</span>
          <span className="payment-status-text">Payment Declined</span>
        </div>
        <div className="payment-card-body">
          <div className="payment-product-row">
            <span className="payment-product-icon">📦</span>
            <div className="payment-product-info">
              <span className="payment-product-name">{product.name}</span>
              <span className="payment-product-price" style={{ color: "#ff453a" }}>Declined</span>
            </div>
          </div>
          <p className="redemption-msg">You have declined to purchase this product.</p>
        </div>
      </div>
    );
  }

  if (isPurchased && purchasedData) {
    return (
      <div className="payment-card purchased">
        <div className="payment-card-header purchased-header">
          <span className="payment-status-icon">✅</span>
          <span className="payment-status-text">Payment Verified</span>
        </div>
        <div className="payment-card-body">
          <div className="purchased-product">
            <span className="purchased-icon">📦</span>
            <div className="purchased-info">
              <span className="purchased-name">{product.name}</span>
              <span className="purchased-price">{product.price}</span>
            </div>
          </div>
          {purchasedData.verification && (
            <div className="receipt-section">
              <span className="receipt-label">Receipt Token</span>
              <code className="redemption-value">{purchasedData.verification.receiptToken}</code>
              <div className="receipt-details">
                <span className="receipt-tx">TX: {purchasedData.verification.txHash?.slice(0, 18)}…</span>
                <span className="receipt-time">Balance: ${(purchasedData.verification.newBalance / 100).toFixed(2)}</span>
              </div>
            </div>
          )}
          {purchasedData.resource && (
            <div className="redemption-section">
              <span className="redemption-label">Resource Access</span>
              <p className="redemption-msg">{purchasedData.resource.message}</p>
              <code className="redemption-value">ID: {purchasedData.resource.resourceId}</code>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!paymentRequired) return null;

  const canAfford = walletInfo && walletInfo.balance >= paymentRequired.priceInCents;

  return (
    <div className="payment-card">
      <div className="payment-card-header">
        <span className="payment-status-icon">🔒</span>
        <span className="payment-status-text">HTTP 402 — Payment Required</span>
        <span className="x402-badge">x402</span>
      </div>
      <div className="payment-card-body">
        <div className="payment-product-row">
          <span className="payment-product-icon">📦</span>
          <div className="payment-product-info">
            <span className="payment-product-name">{product.name}</span>
            <span className="payment-product-price">{product.price}</span>
          </div>
        </div>
        <div className="payment-details">
          <div className="payment-detail-row">
            <span className="payment-detail-label">Network</span>
            <span className="payment-detail-value">{paymentRequired.network}</span>
          </div>
          <div className="payment-detail-row">
            <span className="payment-detail-label">Asset</span>
            <span className="payment-detail-value">{paymentRequired.asset}</span>
          </div>
          <div className="payment-detail-row">
            <span className="payment-detail-label">Amount</span>
            <span className="payment-detail-value amount">{paymentRequired.amount} {paymentRequired.asset}</span>
          </div>
          <div className="payment-detail-row">
            <span className="payment-detail-label">Pay To</span>
            <span className="payment-detail-value address">{paymentRequired.payTo.slice(0, 10)}…{paymentRequired.payTo.slice(-6)}</span>
          </div>
        </div>
        {!metaMaskConnected && (
          <div className="metamask-prompt">
            <span className="metamask-prompt-icon">🦊</span>
            <span className="metamask-prompt-text">Connect MetaMask to pay</span>
          </div>
        )}
        <div className="payment-actions">
          <button
            className={`pay-button ${!canAfford || !metaMaskConnected ? "disabled" : ""}`}
            onClick={() => onPay(product.id)}
            disabled={isPaying || !canAfford || !metaMaskConnected}
          >
            {isPaying ? (
              <>
                <span className="pay-spinner" /> Processing Payment…
              </>
            ) : !metaMaskConnected ? (
              "🦊 Connect MetaMask to Pay"
            ) : !canAfford ? (
              "Insufficient Balance"
            ) : (
              <>🦊 Pay {product.price} via MetaMask</>
            )}
          </button>
          <button
            className="decline-button"
            onClick={() => onDecline(product.id)}
            disabled={isPaying}
          >
            Decline
          </button>
        </div>
      </div>
    </div>
  );
}

// Single chat message
function ChatMessage({ message, onPay, payingProductId, purchasedProducts, metamaskAccount, declinedProducts, onDecline }) {
  const isUser = message.role === "user";
  const isPaying = payingProductId === message.x402?.product?.id;
  const purchasedData = message.x402?.product
    ? purchasedProducts[message.x402.product.id]
    : null;
  const isDeclined = message.x402?.product
    ? !!declinedProducts[message.x402.product.id]
    : false;

  return (
    <div className={`chat-message ${isUser ? "user" : "assistant"}`}>
      {!isUser && (
        <div className="avatar assistant-avatar">
          <span>🤖</span>
        </div>
      )}
      <div className="message-content">
        <div className="message-bubble">
          <p>{message.text}</p>
        </div>
        {/* Show payment card for assistant messages with x402 data */}
        {!isUser && message.x402 && (
          <PaymentCard
            x402Data={message.x402}
            onPay={onPay}
            isPaying={isPaying}
            isPurchased={!!purchasedData}
            purchasedData={purchasedData}
            metamaskAccount={metamaskAccount}
            isDeclined={isDeclined}
            onDecline={onDecline}
          />
        )}
        <span className="message-time">
          {new Date(message.timestamp).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      </div>
      {isUser && (
        <div className="avatar user-avatar">
          <span>👤</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [showMCP, setShowMCP] = useState(false);
  const [latestMCP, setLatestMCP] = useState(null);
  const [hasStarted, setHasStarted] = useState(false);
  const [walletInfo, setWalletInfo] = useState(null);
  const [payingProductId, setPayingProductId] = useState(null);
  const [purchasedProducts, setPurchasedProducts] = useState({});
  const [declinedProducts, setDeclinedProducts] = useState({});
  const [metamaskAccount, setMetamaskAccount] = useState(null);
  const [isConnectingMetaMask, setIsConnectingMetaMask] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping]);

  // Refresh wallet balance
  const refreshWallet = async () => {
    try {
      const info = await x402Client.getBalance();
      setWalletInfo(info);
    } catch (e) {}
  };

  // Send initial greeting on mount
  useEffect(() => {
    if (!hasStarted) {
      getGreeting().then((greeting) => {
        setMessages([
          {
            role: "assistant",
            text: greeting.text,
            timestamp: new Date().toISOString(),
            x402: greeting.x402,
          },
        ]);
        setHasStarted(true);
        if (greeting.x402?.walletInfo) setWalletInfo(greeting.x402.walletInfo);
      });
    }
  }, [hasStarted]);

  // Refresh wallet periodically
  useEffect(() => {
    const interval = setInterval(refreshWallet, 5000);
    return () => clearInterval(interval);
  }, []);

  // ─── MetaMask Connection ──────────────────────────────────────────
  const handleMetaMaskConnect = useCallback(async () => {
    setIsConnectingMetaMask(true);
    try {
      const account = await connectMetaMask();
      setMetamaskAccount(account);
    } catch (err) {
      console.error("MetaMask connection failed:", err);
    }
    setIsConnectingMetaMask(false);
  }, []);

  const handleMetaMaskDisconnect = useCallback(() => {
    setMetamaskAccount(null);
  }, []);

  // Check if already connected on mount & listen for changes
  useEffect(() => {
    async function checkExisting() {
      const account = await getConnectedAccounts();
      if (account) setMetamaskAccount(account);
    }
    checkExisting();

    const cleanup = registerMetaMaskCallbacks({
      onAccountsChanged: (accounts) => {
        if (accounts.length === 0) {
          setMetamaskAccount(null);
        } else {
          setMetamaskAccount((prev) =>
            prev ? { ...prev, address: accounts[0] } : null
          );
          // Refresh chain info
          getConnectedAccounts().then((acc) => {
            if (acc) setMetamaskAccount(acc);
          });
        }
      },
      onChainChanged: () => {
        getConnectedAccounts().then((acc) => {
          if (acc) setMetamaskAccount(acc);
        });
      },
    });

    return cleanup;
  }, []);

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed || isTyping) return;

    // Add user message
    const userMsg = {
      role: "user",
      text: trimmed,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsTyping(true);

    try {
      // Generate AI response (async — calls MCP + x402 servers)
      const response = await generateResponse(trimmed);

      setTimeout(() => {
        const aiMsg = {
          role: "assistant",
          text: response.text,
          timestamp: response.mcpData?.timestamp || new Date().toISOString(),
          x402: response.x402,
        };
        setMessages((prev) => [...prev, aiMsg]);
        setLatestMCP(response.mcpData);
        if (response.x402?.walletInfo) setWalletInfo(response.x402.walletInfo);
        setIsTyping(false);
      }, response.delay + Math.random() * 800);
    } catch (e) {
      setIsTyping(false);
    }
  };

  const handlePay = async (productId) => {
    if (!metamaskAccount) {
      console.error("MetaMask not connected");
      return;
    }

    setPayingProductId(productId);
    try {
      // Find the x402 payment details for this product from messages
      let paymentInfo = null;
      for (const msg of messages) {
        if (msg.x402?.product?.id === productId && msg.x402?.paymentRequired) {
          paymentInfo = msg.x402.paymentRequired;
          break;
        }
      }

      let txHash = null;

      if (paymentInfo) {
        // Send ETH transaction via MetaMask
        txHash = await sendEthTransaction({
          from: metamaskAccount.address,
          to: paymentInfo.payTo,
          value: paymentInfo.amount,
        });
      }

      // Verify payment with x402 server using the real MetaMask tx hash
      const result = await x402Client.payForResource(productId, txHash);
      if (result.status === "purchased") {
        setPurchasedProducts((prev) => ({
          ...prev,
          [productId]: result,
        }));
        await refreshWallet();
      }
    } catch (e) {
      console.error("Payment failed:", e);
      if (e.code === 4001) {
        // User rejected the transaction
        console.log("User rejected MetaMask transaction");
      }
    }
    setPayingProductId(null);
  };

  const handleDecline = useCallback((productId) => {
    setDeclinedProducts((prev) => ({
      ...prev,
      [productId]: true,
    }));
  }, []);

  const handleResetWallet = async () => {
    try {
      const info = await x402Client.resetWallet();
      setWalletInfo(info);
      setPurchasedProducts({});
    } catch (e) {}
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="app-container">
      {/* Background gradient */}
      <div className="bg-gradient" />

      {/* Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-top">
          <div className="brand">
            <div className="brand-icon">🤖</div>
            <div className="brand-text">
              <h1>AI Assistant</h1>
              <span className="brand-sub">MCP + x402 Demo</span>
            </div>
          </div>
        </div>

        <div className="sidebar-nav">
          <button className="nav-item active">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            Chat
          </button>
          <button
            className={`nav-item ${showMCP ? "active" : ""}`}
            onClick={() => setShowMCP(!showMCP)}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
            MCP Panel
          </button>
        </div>

        <div className="sidebar-bottom">
          <MetaMaskPanel
            metamaskAccount={metamaskAccount}
            onConnect={handleMetaMaskConnect}
            onDisconnect={handleMetaMaskDisconnect}
            isConnecting={isConnectingMetaMask}
          />
          <WalletPanel walletInfo={walletInfo} onReset={handleResetWallet} />
          <div className="model-badge">
            <span className="model-dot" />
            AI + MCP + x402
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="main-content">
        {/* Chat area */}
        <div className="chat-area">
          {/* Messages */}
          <div className="messages-container">
            {messages.map((msg, i) => (
              <ChatMessage
                key={i}
                message={msg}
                onPay={handlePay}
                payingProductId={payingProductId}
                purchasedProducts={purchasedProducts}
                metamaskAccount={metamaskAccount}
                declinedProducts={declinedProducts}
                onDecline={handleDecline}
              />
            ))}
            {isTyping && (
              <div className="chat-message assistant">
                <div className="avatar assistant-avatar">
                  <span>🤖</span>
                </div>
                <div className="message-content">
                  <div className="message-bubble typing-bubble">
                    <TypingDots />
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input area */}
          <div className="input-area">
            <div className="input-container">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="What are you looking for?"
                rows={1}
              />
              <button
                className="send-button"
                onClick={handleSend}
                disabled={!input.trim() || isTyping}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <line x1="22" y1="2" x2="11" y2="13" />
                  <polygon points="22 2 15 22 11 13 2 9 22 2" />
                </svg>
              </button>
            </div>
            <p className="input-hint">
              AI discovers products via MCP Discovery and pays via x402 protocol.
            </p>
          </div>
        </div>

        {/* MCP Panel overlay */}
        {showMCP && (
          <div className="mcp-panel-wrapper">
            <MCPPanel mcpData={latestMCP} visible={showMCP} />
          </div>
        )}
      </main>
    </div>
  );
}