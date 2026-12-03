
import React, { useEffect, useState } from "react";
import {
  QrCode,
  Download,
  Copy,
  Check,
  AlertCircle,
  Globe,
} from "lucide-react";

import {
  collection,
  getDocs,
  doc,
  getDoc,
  serverTimestamp,
  runTransaction,
} from "firebase/firestore";

import { auth, db } from "../firebaseConfig";

const TABLES = ["T1", "T2", "T3", "T4", "T5"];

// Generate a secure permanent token when a table has no existing token.
const generateToken = () => {
  const bytes = new Uint8Array(32);
  window.crypto.getRandomValues(bytes);

  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
};

const QRCodeGenerator = () => {
  const [tableNumber, setTableNumber] = useState("T1");
  const [tokens, setTokens] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  // Automatically detects the current website domain.
  // Local development: http://localhost:5174
  // Vercel production: https://your-project.vercel.app
  const baseUrl = window.location.origin;

  useEffect(() => {
    let cancelled = false;

    const loadTokens = async () => {
      try {
        setLoading(true);
        setError("");

        const user = auth.currentUser;

        if (!user) {
          throw new Error("Please log in as admin.");
        }

        const staffSnap = await getDoc(doc(db, "staff", user.uid));

        if (!staffSnap.exists()) {
          throw new Error("Admin account not found.");
        }

        const staffData = staffSnap.data();
        const role = String(staffData.role || "").toLowerCase();

        if (role !== "admin" && staffData.isAdmin !== true) {
          throw new Error("Only an admin can manage table QR codes.");
        }

        // Load existing active tokens as a fallback.
        const snapshot = await getDocs(collection(db, "tableTokens"));
        const existing = {};

        snapshot.forEach((item) => {
          const data = item.data();

          if (
            TABLES.includes(data.tableNumber) &&
            data.active === true &&
            !existing[data.tableNumber]
          ) {
            existing[data.tableNumber] = item.id;
          }
        });

        const result = {};

        for (const table of TABLES) {
          const registryRef = doc(db, "tableRegistry", table);

          const permanentToken = await runTransaction(
            db,
            async (transaction) => {
              const registrySnap = await transaction.get(registryRef);

              if (registrySnap.exists()) {
                const registryData = registrySnap.data();

                if (
                  registryData.active === false ||
                  registryData.tableNumber !== table ||
                  typeof registryData.token !== "string" ||
                  !/^[a-f0-9]{64}$/i.test(registryData.token)
                ) {
                  throw new Error(
                    `Invalid or disabled QR configuration for ${table}.`
                  );
                }

                const registeredToken = registryData.token;
                const tokenRef = doc(db, "tableTokens", registeredToken);
                const tokenSnap = await transaction.get(tokenRef);

                if (tokenSnap.exists()) {
                  const tokenData = tokenSnap.data();

                  if (
                    tokenData.tableNumber !== table ||
                    tokenData.active !== true
                  ) {
                    throw new Error(
                      `The existing QR token for ${table} is invalid or disabled.`
                    );
                  }

                  return registeredToken;
                }

                // Restore a missing token document without changing its token.
                transaction.set(tokenRef, {
                  tableNumber: table,
                  active: true,
                  createdAt: serverTimestamp(),
                });

                return registeredToken;
              }

              // Reuse an existing token for older installations.
              const fallbackToken = existing[table] || generateToken();

              const tokenRef = doc(db, "tableTokens", fallbackToken);
              const tokenSnap = await transaction.get(tokenRef);

              if (tokenSnap.exists()) {
                const tokenData = tokenSnap.data();

                if (
                  tokenData.tableNumber !== table ||
                  tokenData.active !== true
                ) {
                  throw new Error(
                    `An existing token conflict was found for ${table}.`
                  );
                }
              } else {
                transaction.set(tokenRef, {
                  tableNumber: table,
                  active: true,
                  createdAt: serverTimestamp(),
                });
              }

              transaction.set(registryRef, {
                tableNumber: table,
                token: fallbackToken,
                active: true,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });

              return fallbackToken;
            }
          );

          result[table] = permanentToken;
        }

        if (!cancelled) {
          setTokens(result);
        }
      } catch (err) {
        console.error("QR token loading error:", err);

        if (!cancelled) {
          setError(err.message || "Unable to load table QR codes.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadTokens();

    return () => {
      cancelled = true;
    };
  }, []);

  const token = tokens[tableNumber];

  // Generate the customer menu URL.
  const getMenuUrl = () => {
    if (!token) return "";

    return `${baseUrl}/menu?token=${encodeURIComponent(token)}`;
  };

  // Generate QR image URL.
  const getQRCodeUrl = (size) => {
    const url = getMenuUrl();

    if (!url) return "";

    return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(url)}`;
  };

  // Copy customer URL.
  const copyToClipboard = async () => {
    const url = getMenuUrl();

    if (!url) {
      alert("QR URL is not available.");
      return;
    }

    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);

      window.setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch (err) {
      console.error("Clipboard error:", err);
      alert("Unable to copy URL. Please copy it manually.");
    }
  };

  // Download QR code.
  const downloadQRCode = async () => {
    const imageUrl = getQRCodeUrl(300);

    if (!imageUrl) {
      alert("QR code is not available.");
      return;
    }

    try {
      setDownloading(true);

      const response = await fetch(imageUrl);

      if (!response.ok) {
        throw new Error("QR image could not be generated.");
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `QR_Code_Table_${tableNumber}.png`;

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      console.error("QR download error:", err);
      alert("Unable to download QR code. Check your internet connection.");
    } finally {
      setDownloading(false);
    }
  };

  const inputStyle =
    "w-full px-4 py-3 bg-[#fffaf3] border border-[#dfd0bf] rounded-xl text-[#35251e] outline-none";

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#e5d8c9] bg-[#fffaf3] p-8 text-center text-[#765b48]">
        <QrCode className="w-8 h-8 mx-auto mb-3 text-[#a66a3f] animate-pulse" />
        Loading table QR codes...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-700">
        <div className="flex items-center gap-2 mb-2">
          <AlertCircle className="w-5 h-5" />
          <p className="font-semibold">Unable to load QR codes</p>
        </div>

        <p className="text-sm">{error}</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#e7d9c9] bg-[#fffaf3] shadow-[0_8px_30px_rgba(65,43,29,0.07)] overflow-hidden">

      {/* Header */}
      <div className="px-6 py-5 border-b border-[#eadfd2] bg-[#f5ece1]">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#4a3025] flex items-center justify-center">
            <QrCode className="w-6 h-6 text-[#f5d7b5]" />
          </div>

          <div>
            <h3 className="text-lg font-bold text-[#35251e]">
              Table QR Code Generator
            </h3>

            <p className="text-sm text-[#8b7563]">
              Generate permanent QR codes for your café tables
            </p>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-6">

        {/* Automatically detected website URL */}
        <div>
          <label className="block text-sm font-semibold text-[#5a4032] mb-2">
            Website URL
          </label>

          <div className="flex items-center gap-3 px-4 py-3 bg-[#f5ece1] border border-[#dfd0bf] rounded-xl">
            <Globe className="w-5 h-5 text-[#a66a3f] shrink-0" />

            <span className="text-sm font-medium text-[#35251e] break-all">
              {baseUrl}
            </span>

            <span className="ml-auto text-xs font-semibold text-green-700 bg-green-100 px-2 py-1 rounded-lg shrink-0">
              Auto
            </span>
          </div>

          <p className="text-xs text-[#9b8775] mt-2">
            Automatically detected from your current website. No manual URL entry required.
          </p>
        </div>

        {/* Table Selection */}
        <div>
          <label className="block text-sm font-semibold text-[#5a4032] mb-2">
            Select Table
          </label>

          <select
            value={tableNumber}
            onChange={(e) => {
              setTableNumber(e.target.value);
              setCopied(false);
            }}
            className={inputStyle}
          >
            {TABLES.map((table) => (
              <option key={table} value={table}>
                Table {table}
              </option>
            ))}
          </select>
        </div>

        {/* Generated URL */}
        <div className="rounded-xl border border-[#e6d6c5] bg-[#f5ece1] p-4">
          <div className="flex items-center gap-2 mb-3">
            <QrCode className="w-4 h-4 text-[#a66a3f]" />

            <h4 className="text-sm font-bold text-[#4a3025]">
              Generated URL
            </h4>
          </div>

          <div className="rounded-lg border border-[#e2d2c1] bg-[#fffaf3] p-3">
            <p className="text-sm font-medium text-[#35251e] break-all leading-relaxed select-text">
              {getMenuUrl() || "QR URL unavailable."}
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap gap-3">
          <button
            onClick={copyToClipboard}
            disabled={!token || !getMenuUrl()}
            className="flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#4a3025] text-[#fffaf3] font-semibold text-sm hover:bg-[#654432] transition disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {copied ? (
              <Check className="w-4 h-4" />
            ) : (
              <Copy className="w-4 h-4" />
            )}

            {copied ? "Copied!" : "Copy URL"}
          </button>

          <button
            onClick={downloadQRCode}
            disabled={!token || !getMenuUrl() || downloading}
            className="flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-[#c99b70] bg-[#f3e3d1] text-[#70472e] font-semibold text-sm hover:bg-[#ead3bb] transition disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Download className="w-4 h-4" />

            {downloading ? "Downloading..." : "Download QR"}
          </button>
        </div>

        {/* QR Preview */}
        <div className="rounded-2xl border border-[#e7d9c9] bg-[#f8f1e8] p-6 text-center">
          <div className="inline-flex flex-col items-center">
            <div className="bg-white p-4 rounded-2xl shadow-sm border border-[#eadfd2]">
              {token && getMenuUrl() ? (
                <img
                  src={getQRCodeUrl(200)}
                  alt={`QR Code for ${tableNumber}`}
                  className="w-48 h-48"
                />
              ) : (
                <div className="w-48 h-48 flex items-center justify-center text-sm text-[#958477]">
                  QR preview unavailable
                </div>
              )}
            </div>

            <h4 className="text-[#35251e] font-bold mt-4">
              Table {tableNumber}
            </h4>

            <p className="text-sm text-[#8b7563] mt-1">
              Scan to open the digital menu
            </p>

            <span className="inline-flex items-center gap-1.5 mt-3 px-3 py-1.5 rounded-full bg-[#e4efe3] text-[#456344] text-xs font-semibold">
              <Check className="w-3.5 h-3.5" />
              Permanent table assignment
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default QRCodeGenerator;
