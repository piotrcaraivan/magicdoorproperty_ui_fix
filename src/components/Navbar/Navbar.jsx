import React, { useState, useEffect, useCallback, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { RxHamburgerMenu } from "react-icons/rx";

// Basic Ethereum address validation — 0x + 40 hex chars
const isValidAddress = (addr) => /^0x[0-9a-fA-F]{40}$/.test(addr);

// sessionStorage key for persisting the connected address across refreshes.
// sessionStorage (not localStorage) is used intentionally: it clears when the
// browser tab/window is closed, which is a safer UX tradeoff.
const SESSION_KEY = "wallet_address";

const Navbar = () => {
  const [navHeight,    setNavHeight]    = useState(false); // toggles mobile menu open/closed
  const [account,      setAccount]      = useState(null);  // connected MetaMask wallet address
  const [balance,      setBalance]      = useState(null);  // wallet ETH balance
  const [error,        setError]        = useState(null);  // wallet connection error message
  const [loading,      setLoading]      = useState(false); // true while waiting for MetaMask
  const [showTooltip,  setShowTooltip]  = useState(false); // full-address tooltip after 5s hover

  // Ref to hold the hover timeout so we can cancel it on mouse-leave
  const hoverTimerRef = useRef(null);

  const navigate = useNavigate();
  const gotoHome = () => navigate("/");

  // Trims a full address to "0x1234...abcd" format for display
  const shortAddr = (addr) =>
    addr ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : "";

  // Persists the connected address to sessionStorage (address is public data)
  const persistAccount = (addr) => {
    if (addr) {
      sessionStorage.setItem(SESSION_KEY, addr);
    } else {
      sessionStorage.removeItem(SESSION_KEY);
    }
  };

  // Fetches the ETH balance for the given address via MetaMask RPC.
  // Response is a hex string (wei), converted to ETH with 4 decimal places.
  const fetchBalance = useCallback(async (addr) => {
    if (!window.ethereum) return;
    try {
      const hex = await window.ethereum.request({
        method: "eth_getBalance",
        params: [addr, "latest"],
      });
      const eth = (parseInt(hex, 16) / 1e18).toFixed(4);
      setBalance(eth);
    } catch {
      // Silently fail — balance display is non-critical
      setBalance(null);
    }
  }, []);

  // Clears wallet state and removes persisted address
  const disconnect = useCallback(() => {
    setAccount(null);
    setBalance(null);
    setError(null);
    persistAccount(null);
  }, []);

  // Maps known MetaMask error codes/messages to safe, user-friendly strings.
  // Avoids leaking raw internal error details to the UI.
  const safeErrorMessage = (err) => {
    if (err?.code === 4001) return "Connection rejected by user";
    if (err?.code === -32002) return "Connection request already pending — check MetaMask";
    if (err?.message === "Invalid wallet address received") return err.message;
    return "Connection failed — please try again";
  };

  // Prompts the user to connect their MetaMask wallet, validates the address,
  // then loads the balance and persists the address for refresh survival.
  const connectWallet = useCallback(async () => {
    if (!window.ethereum) {
      setError("INSTALL_METAMASK");
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const accounts = await window.ethereum.request({
        method: "eth_requestAccounts",
      });
      const addr = accounts[0];

      // Validate address format before trusting it
      if (!isValidAddress(addr)) {
        throw new Error("Invalid wallet address received");
      }

      setAccount(addr);
      persistAccount(addr);
      await fetchBalance(addr);
    } catch (err) {
      setError(safeErrorMessage(err));
      setAccount(null);
      setBalance(null);
      persistAccount(null);
    } finally {
      setLoading(false);
    }
  }, [fetchBalance]);

  // On mount: silently restore wallet if it was connected in this session.
  // Uses eth_accounts (no user prompt) to verify MetaMask still has permissions.
  useEffect(() => {
    const saved = sessionStorage.getItem(SESSION_KEY);
    if (!saved || !isValidAddress(saved) || !window.ethereum) return;

    window.ethereum
      .request({ method: "eth_accounts" })
      .then((accounts) => {
        const match = accounts.find(
          (a) => a.toLowerCase() === saved.toLowerCase()
        );
        if (match) {
          setAccount(match);
          fetchBalance(match);
        } else {
          // MetaMask no longer permits this account — clear stale storage
          persistAccount(null);
        }
      })
      .catch(() => persistAccount(null));
  }, [fetchBalance]);

  // Listens for MetaMask account/chain changes and syncs state accordingly
  useEffect(() => {
    if (!window.ethereum) return;
    const onAccountsChanged = (accounts) => {
      if (accounts.length === 0) {
        disconnect(); // user removed all accounts in MetaMask
      } else {
        const addr = accounts[0];
        if (isValidAddress(addr)) {
          setAccount(addr);
          persistAccount(addr);
          fetchBalance(addr);
        }
      }
    };
    // Persist state before reload so it survives the network switch
    const onChainChanged = () => {
      sessionStorage.setItem(SESSION_KEY, sessionStorage.getItem(SESSION_KEY) ?? "");
      window.location.reload();
    };
    window.ethereum.on("accountsChanged", onAccountsChanged);
    window.ethereum.on("chainChanged", onChainChanged);
    return () => {
      window.ethereum.removeListener("accountsChanged", onAccountsChanged);
      window.ethereum.removeListener("chainChanged", onChainChanged);
    };
  }, [fetchBalance, disconnect]);

  // Auto-refresh balance every 30 s while connected to stay current
  useEffect(() => {
    if (!account) return;
    const id = setInterval(() => fetchBalance(account), 30_000);
    return () => clearInterval(id);
  }, [account, fetchBalance]);

  // Show full-address tooltip after the user hovers for 5 seconds
  const onHoverStart = () => {
    hoverTimerRef.current = setTimeout(() => setShowTooltip(true), 5000);
  };
  const onHoverEnd = () => {
    clearTimeout(hoverTimerRef.current);
    setShowTooltip(false);
  };

  // Always clean up the hover timer if the component unmounts mid-hover
  useEffect(() => {
    return () => clearTimeout(hoverTimerRef.current);
  }, []);

  return (
    <>
      {/* "show nav" expands the nav on mobile via CSS, "nav" keeps it collapsed */}
      <nav className={navHeight ? "show nav" : "nav"}>
        <div className="logo" onClick={gotoHome}>PROPERTY RENTALS</div>

        <ul>
          <li><Link to="/aboutus">ABOUT US</Link></li>
          <li><Link to="/villas">VILLAS</Link></li>
          <li><Link to="/contact">CONTACT</Link></li>
        </ul>

        <div className="wallet-block">
          {account ? (
            <>
              {/* Balance row: Ξ symbol + 4-decimal ETH amount */}
              <span className="wallet-balance">
                <span className="eth-symbol">Ξ</span> {balance ?? "—"}
              </span>

              {/* Wrapper tracks hover to reveal the full-address tooltip after 5s */}
              <div
                className="wallet-btn-wrap"
                onMouseEnter={onHoverStart}
                onMouseLeave={onHoverEnd}
              >
                <button className="btn-wallet connected" onClick={disconnect}>
                  {shortAddr(account)}
                </button>
                {showTooltip && (
                  <div className="wallet-tooltip">{account}</div>
                )}
              </div>
            </>
          ) : (
            <>
              {error && (
                error === "INSTALL_METAMASK" ? (
                  <span className="wallet-error">
                    MetaMask not found.{" "}
                    <a
                      href="https://metamask.io/download/"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Install it here
                    </a>
                  </span>
                ) : (
                  <span className="wallet-error">{error}</span>
                )
              )}
              <button
                className={`btn-wallet${loading ? " loading" : ""}`}
                onClick={connectWallet}
                disabled={loading}
              >
                {loading ? <span className="wallet-spinner" /> : "Connect Wallet"}
              </button>
            </>
          )}
        </div>

        <RxHamburgerMenu className="hamburger" onClick={() => setNavHeight(!navHeight)} />
      </nav>
    </>
  );
};

export default Navbar;