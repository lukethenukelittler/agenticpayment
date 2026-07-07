// MetaMask Wallet Integration
// Handles connecting to MetaMask, sending ETH transactions, and monitoring account/network changes

// Check if MetaMask (or compatible provider) is installed
export function isMetaMaskInstalled() {
  return typeof window !== "undefined" && typeof window.ethereum !== "undefined";
}

// Connect to MetaMask and return account info
export async function connectMetaMask() {
  if (!isMetaMaskInstalled()) {
    throw new Error("MetaMask is not installed. Please install the MetaMask browser extension.");
  }

  const accounts = await window.ethereum.request({
    method: "eth_requestAccounts",
  });

  if (!accounts || accounts.length === 0) {
    throw new Error("No accounts found. Please unlock MetaMask and try again.");
  }

  const chainId = await window.ethereum.request({ method: "eth_chainId" });

  return {
    address: accounts[0],
    chainId,
    chainName: getChainName(chainId),
  };
}

// Get current connected accounts (without prompting)
export async function getConnectedAccounts() {
  if (!isMetaMaskInstalled()) return null;

  try {
    const accounts = await window.ethereum.request({
      method: "eth_accounts",
    });
    if (accounts && accounts.length > 0) {
      const chainId = await window.ethereum.request({ method: "eth_chainId" });
      return {
        address: accounts[0],
        chainId,
        chainName: getChainName(chainId),
      };
    }
  } catch (e) {
    // Silently fail
  }
  return null;
}

// Send an ETH transaction via MetaMask
export async function sendEthTransaction({ to, value, from }) {
  if (!isMetaMaskInstalled()) {
    throw new Error("MetaMask is not installed");
  }

  // Convert ETH amount to wei hex string
  const valueInWei = ethToWeiHex(value);

  const txParams = {
    from,
    to,
    value: valueInWei,
  };

  // This will prompt the MetaMask popup for user confirmation
  const txHash = await window.ethereum.request({
    method: "eth_sendTransaction",
    params: [txParams],
  });

  return txHash;
}

// Register listeners for account and chain changes
export function registerMetaMaskCallbacks({ onAccountsChanged, onChainChanged }) {
  if (!isMetaMaskInstalled()) return () => {};

  const handleAccountsChanged = (accounts) => {
    if (onAccountsChanged) {
      onAccountsChanged(accounts);
    }
  };

  const handleChainChanged = (chainId) => {
    if (onChainChanged) {
      onChainChanged(chainId);
    }
  };

  window.ethereum.on("accountsChanged", handleAccountsChanged);
  window.ethereum.on("chainChanged", handleChainChanged);

  // Return cleanup function
  return () => {
    window.ethereum.removeListener("accountsChanged", handleAccountsChanged);
    window.ethereum.removeListener("chainChanged", handleChainChanged);
  };
}

// ─── Helpers ─────────────────────────────────────────────────

function ethToWeiHex(ethAmount) {
  // 1 ETH = 1e18 wei
  const wei = BigInt(Math.floor(parseFloat(ethAmount) * 1e18));
  return "0x" + wei.toString(16);
}

function getChainName(chainIdHex) {
  const chains = {
    "0x1": "Ethereum Mainnet",
    "0x5": "Goerli Testnet",
    "0xaa36a7": "Sepolia Testnet",
    "0x89": "Polygon Mainnet",
    "0x13881": "Polygon Mumbai",
    "0xa4b1": "Arbitrum One",
    "0xa86a": "Avalanche C-Chain",
    "0x2105": "Base Mainnet",
    "0x14a34": "Base Sepolia",
    "0xa": "Optimism",
  };
  return chains[chainIdHex] || `Chain ${chainIdHex}`;
}