
import React, { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShoppingCart,
  Plus,
  Minus,
  X,
  CheckCircle,
  AlertCircle,
  Coffee,
  Search,
  MapPin,
  UtensilsCrossed,
  ChevronRight,
  ArrowLeft,
  Trash2,
  Clock,
  ChefHat,
  Bell,
  PackageCheck,
  RefreshCw
} from "lucide-react";

import {
  collection,
  onSnapshot,
  serverTimestamp,
  doc,
  getDoc,
  runTransaction
} from "firebase/firestore";

import { db } from "../firebaseConfig";

const ALLOWED_TABLES = ["T1", "T2", "T3", "T4", "T5"];

const ORDER_STEPS = [
  {
    status: "Pending",
    label: "Order Placed",
    description: "Your order has been received",
    icon: Clock
  },
  {
    status: "Preparing",
    label: "Preparing",
    description: "Our kitchen is preparing your food",
    icon: ChefHat
  },
  {
    status: "Served",
    label: "Served",
    description: "Your order has been served",
    icon: Bell
  },
  {
    status: "Completed",
    label: "Completed",
    description: "Enjoy your meal!",
    icon: PackageCheck
  }
];

const CustomerMenu = () => {
  const [tableToken] = useState(
    () => new URLSearchParams(window.location.search).get("token") || ""
  );

  const [tableNumber, setTableNumber] = useState(null);
  const [sessionId, setSessionId] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [accessLoading, setAccessLoading] = useState(true);
  const [accessError, setAccessError] = useState("");

  const [menu, setMenu] = useState([]);
  const [menuLoading, setMenuLoading] = useState(true);
  const [cart, setCart] = useState([]);

  const [showCart, setShowCart] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);

  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState(false);
  const [lastOrderId, setLastOrderId] = useState("");

  const [customerInfo, setCustomerInfo] = useState({
    name: "",
    phone: "",
    email: ""
  });

  const [settings, setSettings] = useState({
    taxPercent: 5,
    restaurantName: "Smart Café",
    contact: "",
    logoURL: "",
    address: "",
    phone: ""
  });

  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [priceRange, setPriceRange] = useState("all");

  const trackingStorageKey = `cafeTrackedOrders:${tableToken}`;

  const [trackedOrders, setTrackedOrders] = useState(() => {
    try {
      const token =
        new URLSearchParams(window.location.search).get("token") || "";

      const saved = sessionStorage.getItem(
        `cafeTrackedOrders:${token}`
      );

      return saved ? JSON.parse(saved) : [];
    } catch (error) {
      console.error("Tracking storage error:", error);
      return [];
    }
  });

  const [liveOrderStatuses, setLiveOrderStatuses] = useState({});
  const [trackingErrors, setTrackingErrors] = useState({});

  const menuCol = useMemo(() => collection(db, "menu"), []);

  const generateSecureToken = () => {
    if (!window.crypto?.getRandomValues) {
      throw new Error(
        "Secure ID generation is not supported by this browser."
      );
    }

    const bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);

    return Array.from(bytes)
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  };

  // Validate permanent QR token and staff-created active session.
  useEffect(() => {
    let cancelled = false;
    let unsubscribeSession = null;

    const validateTableToken = async () => {
      if (!tableToken) {
        setAccessError(
          "Please scan the QR code provided at your table."
        );
        setAccessLoading(false);
        return;
      }

      try {
        const tokenRef = doc(db, "tableTokens", tableToken);
        const tokenSnap = await getDoc(tokenRef);

        if (cancelled) return;

        if (!tokenSnap.exists()) {
          setAccessError("This table QR code is invalid.");
          setAccessLoading(false);
          return;
        }

        const tokenData = tokenSnap.data();

        if (
          tokenData.active !== true ||
          !ALLOWED_TABLES.includes(tokenData.tableNumber)
        ) {
          setAccessError(
            "This table QR code is inactive or invalid."
          );
          setAccessLoading(false);
          return;
        }

        const currentTable = tokenData.tableNumber;
        const sessionRef = doc(db, "tableSessions", currentTable);
        const sessionSnap = await getDoc(sessionRef);

        if (cancelled) return;

        if (
          !sessionSnap.exists() ||
          sessionSnap.data().active !== true ||
          !sessionSnap.data().sessionId
        ) {
          setAccessError(
            "This table is not currently accepting orders. Please contact café staff."
          );
          setAccessLoading(false);
          return;
        }

        const currentSessionId = sessionSnap.data().sessionId;
        const storageKey = `cafeSession:${tableToken}`;
        const savedSessionId = sessionStorage.getItem(storageKey);

        // Prevent an already-open tab from silently switching to
        // a new table session after its previous session was closed.
        if (savedSessionId && savedSessionId !== currentSessionId) {
          setAccessError(
            "Your previous table session has ended. Please contact café staff."
          );
          setAccessLoading(false);
          return;
        }

        if (!savedSessionId) {
          sessionStorage.setItem(storageKey, currentSessionId);
        }

        setTableNumber(currentTable);
        setSessionId(currentSessionId);
        setAccessError("");

        unsubscribeSession = onSnapshot(
          sessionRef,
          (snapshot) => {
            if (cancelled) return;

            if (
              !snapshot.exists() ||
              snapshot.data().active !== true ||
              snapshot.data().sessionId !== currentSessionId
            ) {
              setSessionExpired(true);
              setCart([]);
              setShowCart(false);
              setShowCheckout(false);
            }
          },
          (error) => {
            console.error("Session listener error:", error);
            setSessionExpired(true);
          }
        );
      } catch (error) {
        console.error("Table validation error:", error);

        if (!cancelled) {
          setAccessError(
            "Unable to validate your table. Please try again."
          );
        }
      } finally {
        if (!cancelled) {
          setAccessLoading(false);
        }
      }
    };

    validateTableToken();

    return () => {
      cancelled = true;

      if (unsubscribeSession) {
        unsubscribeSession();
      }
    };
  }, [tableToken]);

  // Load menu and restaurant settings.
  useEffect(() => {
    if (!tableNumber || sessionExpired) return;

    setMenuLoading(true);

    const unsubscribeMenu = onSnapshot(
      menuCol,
      (snapshot) => {
        const data = snapshot.docs.map((item) => ({
          id: item.id,
          ...item.data()
        }));

        setMenu(data.filter((item) => item.available !== false));
        setMenuLoading(false);
      },
      (error) => {
        console.error("Menu loading error:", error);
        setMenuLoading(false);
      }
    );

    const loadSettings = async () => {
      try {
        const settingsRef = doc(db, "settings", "app");
        const settingsSnap = await getDoc(settingsRef);

        if (settingsSnap.exists()) {
          const data = settingsSnap.data();

          setSettings({
            taxPercent: data.taxPercent ?? 5,
            restaurantName: data.restaurantName || "Smart Café",
            logoURL: data.logoURL || "",
            contact: data.contact || "",
            address: data.address || "",
            phone: data.phone || ""
          });
        }
      } catch (error) {
        console.error("Settings loading error:", error);
      }
    };

    loadSettings();

    return () => unsubscribeMenu();
  }, [menuCol, tableNumber, sessionExpired]);

  // Save tracked orders in this browser tab.
  useEffect(() => {
    try {
      sessionStorage.setItem(
        trackingStorageKey,
        JSON.stringify(trackedOrders)
      );
    } catch (error) {
      console.error("Could not save tracked orders:", error);
    }
  }, [trackedOrders, trackingStorageKey]);

  // Listen to each customer's individual order status.
  useEffect(() => {
    if (!tableNumber || trackedOrders.length === 0) return;

    const unsubscribers = trackedOrders.map((trackingToken) => {
      const statusRef = doc(db, "orderStatus", trackingToken);

      return onSnapshot(
        statusRef,
        (snapshot) => {
          if (snapshot.exists()) {
            const statusData = snapshot.data();

            setLiveOrderStatuses((previous) => ({
              ...previous,
              [trackingToken]: statusData
            }));

            setTrackingErrors((previous) => {
              const updated = { ...previous };
              delete updated[trackingToken];
              return updated;
            });
          } else {
            setTrackingErrors((previous) => ({
              ...previous,
              [trackingToken]: "Order status is not available."
            }));
          }
        },
        (error) => {
          console.error("Order tracking listener error:", error);

          setTrackingErrors((previous) => ({
            ...previous,
            [trackingToken]:
              "Unable to load this order's status. Please try again."
          }));
        }
      );
    });

    return () => {
      unsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  }, [trackedOrders, tableNumber]);

  const categories = useMemo(() => {
    const cats = [
      ...new Set(menu.map((item) => item.category).filter(Boolean))
    ];

    return ["all", ...cats];
  }, [menu]);

  const filteredMenu = useMemo(() => {
    return menu.filter((item) => {
      const search = searchTerm.toLowerCase();

      const matchesSearch =
        !searchTerm ||
        item.name?.toLowerCase().includes(search) ||
        item.description?.toLowerCase().includes(search);

      const matchesCategory =
        selectedCategory === "all" ||
        item.category === selectedCategory;

      const price = Number(item.price) || 0;

      const matchesPrice =
        priceRange === "all" ||
        (priceRange === "low" && price <= 200) ||
        (priceRange === "medium" && price > 200 && price <= 500) ||
        (priceRange === "high" && price > 500);

      return matchesSearch && matchesCategory && matchesPrice;
    });
  }, [menu, searchTerm, selectedCategory, priceRange]);

  const addToCart = (item) => {
    if (sessionExpired) return;

    setCart((previous) => {
      const existing = previous.find(
        (cartItem) => cartItem.id === item.id
      );

      if (existing) {
        return previous.map((cartItem) =>
          cartItem.id === item.id
            ? {
              ...cartItem,
              quantity: cartItem.quantity + 1
            }
            : cartItem
        );
      }

      return [...previous, { ...item, quantity: 1 }];
    });
  };

  const removeFromCart = (itemId) => {
    setCart((previous) =>
      previous.filter((item) => item.id !== itemId)
    );
  };

  const updateQuantity = (itemId, newQuantity) => {
    if (newQuantity <= 0) {
      removeFromCart(itemId);
      return;
    }

    setCart((previous) =>
      previous.map((item) =>
        item.id === itemId
          ? { ...item, quantity: newQuantity }
          : item
      )
    );
  };

  const getItemQuantity = (itemId) => {
    return cart.find((item) => item.id === itemId)?.quantity || 0;
  };

  const cartItemCount = cart.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  const getCartTotal = () => {
    const subtotal = cart.reduce(
      (sum, item) =>
        sum +
        Number(item.price || 0) * Number(item.quantity || 0),
      0
    );

    const tax =
      (subtotal * Number(settings.taxPercent || 0)) / 100;

    return {
      subtotal,
      tax,
      total: subtotal + tax
    };
  };

  // Place an order only inside an existing active session.
  // The customer page must never create or reactivate a session.
  const placeOrder = async () => {
    if (
      !tableNumber ||
      !ALLOWED_TABLES.includes(tableNumber) ||
      !tableToken ||
      !sessionId ||
      sessionExpired
    ) {
      alert(
        "Your table session has expired. Please contact café staff."
      );
      return;
    }

    if (cart.length === 0) {
      alert("Your cart is empty.");
      return;
    }

    if (!customerInfo.name.trim()) {
      alert("Please enter your name.");
      return;
    }

    if (placingOrder) return;

    try {
      setPlacingOrder(true);

      const { subtotal, tax, total } = getCartTotal();

      const cleanItems = cart.map((item) => ({
        id: item.id,
        name: item.name || "",
        price: Number(item.price) || 0,
        quantity: Number(item.quantity) || 1
      }));

      const orderRef = doc(collection(db, "orders"));
      const trackingToken = generateSecureToken();
      const statusRef = doc(db, "orderStatus", trackingToken);
      const sessionRef = doc(db, "tableSessions", tableNumber);

      await runTransaction(db, async (transaction) => {
        // Verify the active session inside the transaction.
        const sessionSnap = await transaction.get(sessionRef);

        if (!sessionSnap.exists()) {
          throw new Error("TABLE_SESSION_EXPIRED");
        }

        const currentSession = sessionSnap.data();

        if (
          currentSession.active !== true ||
          currentSession.sessionId !== sessionId ||
          currentSession.tableToken !== tableToken
        ) {
          throw new Error("TABLE_SESSION_EXPIRED");
        }

        const orderData = {
          tableNumber,
          tableToken,
          sessionId,
          trackingToken,

          customerName: customerInfo.name.trim(),
          customerPhone: customerInfo.phone.trim(),
          customerEmail: customerInfo.email.trim(),

          items: cleanItems,

          status: "Pending",

          timestamp: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),

          taxPercent: Number(settings.taxPercent || 0),
          subtotal,
          tax,
          total
        };

        transaction.set(orderRef, orderData);

        // IMPORTANT:
        // These fields exactly match your Firestore orderStatus rules.
        // Do not add sessionId here.
        transaction.set(statusRef, {
          trackingToken,
          orderId: orderRef.id,
          tableNumber,
          status: "Pending",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      });

      setLastOrderId(orderRef.id);

      setTrackedOrders((previous) =>
        previous.includes(trackingToken)
          ? previous
          : [...previous, trackingToken]
      );

      setOrderSuccess(true);

      setCart([]);
      setShowCart(false);
      setShowCheckout(false);

      window.scrollTo({
        top: 0,
        behavior: "smooth"
      });

      window.setTimeout(() => {
        setOrderSuccess(false);
      }, 6000);
    } catch (error) {
      console.error("Error placing order:", error);

      if (error.message === "TABLE_SESSION_EXPIRED") {
        setSessionExpired(true);
        setCart([]);
        setShowCart(false);
        setShowCheckout(false);

        alert(
          "Your table session has ended. Please contact café staff."
        );
      } else if (error.code === "permission-denied") {
        console.error(
          "Firestore rejected the order. Check the orders and orderStatus rules.",
          error
        );

        alert(
          "Order permission denied by Firebase. Please contact café staff."
        );
      } else {
        alert(
          error.message || "Error placing order. Please try again."
        );
      }
    } finally {
      setPlacingOrder(false);
    }
  };

  const getOrderStep = (status) => {
    return ORDER_STEPS.findIndex(
      (step) => step.status === status
    );
  };

  const removeTrackedOrder = (trackingToken) => {
    const confirmed = window.confirm(
      "Remove this order from your tracking list? This will not cancel the order."
    );

    if (!confirmed) return;

    setTrackedOrders((previous) =>
      previous.filter((token) => token !== trackingToken)
    );

    setLiveOrderStatuses((previous) => {
      const updated = { ...previous };
      delete updated[trackingToken];
      return updated;
    });
  };

  const inputClass =
    "w-full px-4 py-3 bg-[#fffaf3] border border-[#e8d9ca] rounded-xl text-[#35251e] placeholder-[#a89585] focus:outline-none focus:ring-2 focus:ring-[#a66a3f]/30 focus:border-[#a66a3f] transition";

  const primaryButton =
    "bg-[#a66a3f] hover:bg-[#8b5735] text-white font-bold rounded-xl transition-all duration-200";

  // Loading screen.
  if (accessLoading) {
    return (
      <div className="min-h-screen bg-[#f7f3ed] flex items-center justify-center p-6">
        <div className="text-center">
          <div className="w-16 h-16 rounded-2xl bg-[#35251e] flex items-center justify-center mx-auto mb-5 shadow-lg">
            <Coffee className="w-8 h-8 text-[#e3b58e] animate-pulse" />
          </div>

          <p className="text-[#35251e] font-semibold text-lg">
            Preparing your café experience...
          </p>

          <p className="text-[#907c6d] text-sm mt-2">
            Validating your table QR code
          </p>
        </div>
      </div>
    );
  }

  // Invalid QR screen.
  if (accessError || !tableNumber) {
    return (
      <div className="min-h-screen bg-[#f7f3ed] flex items-center justify-center p-5">
        <div className="bg-white rounded-3xl p-8 shadow-xl border border-[#eadfd3] text-center max-w-md w-full">
          <div className="w-20 h-20 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-6">
            <AlertCircle className="w-10 h-10 text-red-500" />
          </div>

          <h2 className="text-2xl font-bold text-[#35251e] mb-3">
            Table Unavailable
          </h2>

          <p className="text-[#806d60] mb-5">
            {accessError || "This table QR code is invalid."}
          </p>

          <div className="bg-[#f7f3ed] rounded-xl p-4 text-sm text-[#a66a3f] font-semibold">
            Please contact café staff to activate your table session.
          </div>
        </div>
      </div>
    );
  }

  // Expired session screen.
  if (sessionExpired) {
    return (
      <div className="min-h-screen bg-[#f7f3ed] flex items-center justify-center p-5">
        <div className="bg-white rounded-3xl p-8 shadow-xl border border-[#eadfd3] text-center max-w-md w-full">
          <div className="w-20 h-20 rounded-full bg-amber-50 flex items-center justify-center mx-auto mb-6">
            <Clock className="w-10 h-10 text-amber-600" />
          </div>

          <h2 className="text-2xl font-bold text-[#35251e] mb-3">
            Table Session Ended
          </h2>

          <p className="text-[#806d60] mb-5">
            This table session has been closed. Online ordering is no longer
            available through this session.
          </p>

          <div className="bg-[#f7f3ed] rounded-xl p-4 text-sm text-[#a66a3f] font-semibold">
            Please contact café staff if you need assistance.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f7f3ed] text-[#35251e] pb-24 sm:pb-0">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-[#fffaf3]/95 backdrop-blur-md border-b border-[#eadfd3] shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {settings.logoURL ? (
                <img
                  src={settings.logoURL}
                  alt={settings.restaurantName}
                  className="w-12 h-12 rounded-xl object-cover shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-[#35251e] flex items-center justify-center shadow-md shrink-0">
                  <Coffee className="w-7 h-7 text-[#e3b58e]" />
                </div>
              )}

              <div className="min-w-0">
                <h1 className="text-lg sm:text-2xl font-extrabold text-[#35251e] truncate">
                  {settings.restaurantName}
                </h1>

                <p className="text-xs text-[#a66a3f] font-semibold">
                  Fresh food. Great moments.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="hidden sm:flex items-center gap-2 bg-[#f0e5d9] px-3 py-2 rounded-lg text-sm font-semibold text-[#6d4c39]">
                <MapPin className="w-4 h-4 text-[#a66a3f]" />
                Table {tableNumber}
              </div>

              <button
                onClick={() => setShowCart(true)}
                disabled={sessionExpired}
                className={`relative ${primaryButton} px-4 py-3 flex items-center gap-2 shadow-md active:scale-95 disabled:opacity-50`}
              >
                <ShoppingCart className="w-5 h-5" />
                <span className="hidden sm:inline">Your Cart</span>

                <span className="bg-white text-[#8b5735] rounded-full min-w-6 h-6 px-1 flex items-center justify-center text-xs font-extrabold">
                  {cartItemCount}
                </span>
              </button>
            </div>
          </div>

          <div className="sm:hidden mt-3">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#806d60] bg-[#f0e5d9] px-3 py-1.5 rounded-full">
              <MapPin className="w-3.5 h-3.5 text-[#a66a3f]" />
              Ordering from Table {tableNumber}
            </span>
          </div>
        </div>
      </header>

      {/* Order success message */}
      <AnimatePresence>
        {orderSuccess && (
          <motion.div
            initial={{ opacity: 0, y: -15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            className="max-w-7xl mx-auto px-4 sm:px-6 pt-5"
          >
            <div className="bg-green-50 border border-green-200 rounded-2xl p-4 flex items-start gap-3">
              <CheckCircle className="w-6 h-6 text-green-600 shrink-0 mt-0.5" />

              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-green-800">
                  Order sent to the kitchen!
                </h3>

                <p className="text-sm text-green-700 mt-1">
                  Your order has been received. Follow its live progress in
                  the Your Orders section on this page.
                </p>

                {lastOrderId && (
                  <p className="text-xs text-green-700 mt-2 break-all">
                    Order ID: {lastOrderId}
                  </p>
                )}
              </div>

              <button
                onClick={() => setOrderSuccess(false)}
                aria-label="Dismiss message"
                className="text-green-700 hover:text-green-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live customer order tracking */}
      {trackedOrders.length > 0 && (
        <section
          id="your-orders"
          className="max-w-7xl mx-auto px-4 sm:px-6 pt-7"
        >
          <div className="bg-white rounded-3xl border border-[#eadfd3] shadow-sm p-5 sm:p-7">
            <div className="flex items-center justify-between gap-3 mb-6">
              <div>
                <p className="text-xs uppercase tracking-[2px] font-bold text-[#a66a3f]">
                  Live Updates
                </p>

                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#35251e] mt-1">
                  Your Orders
                </h2>

                <p className="text-sm text-[#907c6d] mt-1">
                  Your order progress updates automatically.
                </p>
              </div>

              <div className="bg-[#f0e5d9] rounded-xl px-3 py-2 text-sm font-bold text-[#805438] shrink-0">
                Table {tableNumber}
              </div>
            </div>

            <div className="space-y-5">
              {[...trackedOrders].reverse().map((trackingToken) => {
                const order = liveOrderStatuses[trackingToken];
                const status = order?.status || "Pending";
                const currentStep = getOrderStep(status);
                const isCancelled = status === "Cancelled";
                const error = trackingErrors[trackingToken];

                const statusColors = {
                  Pending: "bg-gray-100 text-gray-700",
                  Preparing: "bg-amber-100 text-amber-800",
                  Served: "bg-blue-100 text-blue-700",
                  Completed: "bg-green-100 text-green-700",
                  Cancelled: "bg-red-100 text-red-700"
                };

                return (
                  <motion.div
                    key={trackingToken}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="border border-[#eadfd3] rounded-2xl p-4 sm:p-5 bg-[#fffdf9]"
                  >
                    <div className="flex items-center justify-between gap-3 mb-5">
                      <div className="min-w-0">
                        <p className="text-xs text-[#a66a3f] font-bold uppercase tracking-wider">
                          Your Order
                        </p>

                        <p className="text-sm font-bold text-[#35251e] mt-1 break-all">
                          {order?.orderId
                            ? `#${order.orderId}`
                            : "Connecting to order..."}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {order && (
                          <span
                            className={`px-3 py-2 rounded-full text-xs font-extrabold ${statusColors[status] ||
                              "bg-gray-100 text-gray-700"
                              }`}
                          >
                            {status}
                          </span>
                        )}

                        <button
                          onClick={() => removeTrackedOrder(trackingToken)}
                          title="Remove from tracking list"
                          aria-label="Remove order from tracking list"
                          className="w-8 h-8 flex items-center justify-center rounded-lg text-[#a89585] hover:bg-red-50 hover:text-red-600 transition"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {error ? (
                      <div className="bg-red-50 border border-red-100 rounded-xl p-4 text-sm text-red-700">
                        {error}
                      </div>
                    ) : !order ? (
                      <div className="flex items-center gap-3 py-4 text-sm text-[#907c6d]">
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        Connecting to live order status...
                      </div>
                    ) : isCancelled ? (
                      <div className="rounded-xl bg-red-50 border border-red-100 p-4 text-red-700">
                        <div className="flex items-center gap-2 font-bold">
                          <AlertCircle className="w-5 h-5" />
                          Order Cancelled
                        </div>

                        <p className="text-sm mt-2">
                          This order has been cancelled. Please contact the
                          café staff if you need assistance.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="relative mt-2">
                          <div className="absolute left-[12.5%] right-[12.5%] top-5 h-1 bg-[#eee3d8] rounded-full" />

                          <div
                            className="absolute left-[12.5%] top-5 h-1 bg-[#a66a3f] rounded-full transition-all duration-500"
                            style={{
                              width:
                                currentStep <= 0
                                  ? "0%"
                                  : `${(currentStep / 3) * 75}%`
                            }}
                          />

                          <div className="relative grid grid-cols-4 gap-1">
                            {ORDER_STEPS.map((step, stepIndex) => {
                              const StepIcon = step.icon;
                              const completed =
                                currentStep >= 0 &&
                                stepIndex <= currentStep;
                              const active = stepIndex === currentStep;

                              return (
                                <div
                                  key={step.status}
                                  className="flex flex-col items-center text-center min-w-0"
                                >
                                  <div
                                    className={`w-10 h-10 rounded-full flex items-center justify-center border-4 border-white transition-all duration-300 ${completed
                                        ? "bg-[#a66a3f] text-white shadow-md"
                                        : "bg-[#f0e5d9] text-[#a89585]"
                                      } ${active
                                        ? "ring-4 ring-[#a66a3f]/20 scale-110"
                                        : ""
                                      }`}
                                  >
                                    {completed ? (
                                      <CheckCircle className="w-5 h-5" />
                                    ) : (
                                      <StepIcon className="w-4 h-4" />
                                    )}
                                  </div>

                                  <p
                                    className={`text-[10px] sm:text-xs mt-2 font-bold ${active
                                        ? "text-[#a66a3f]"
                                        : completed
                                          ? "text-[#68452f]"
                                          : "text-[#a89585]"
                                      }`}
                                  >
                                    {step.label}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="mt-5 bg-[#f7f3ed] rounded-xl p-3 flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-white flex items-center justify-center shrink-0">
                            <CheckCircle className="w-5 h-5 text-[#a66a3f]" />
                          </div>

                          <div>
                            <p className="text-sm font-bold text-[#493023]">
                              {ORDER_STEPS[currentStep]?.description ||
                                "Your order status is being updated."}
                            </p>

                            <p className="text-xs text-[#907c6d] mt-1">
                              This status updates automatically.
                            </p>
                          </div>
                        </div>
                      </>
                    )}
                  </motion.div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Menu intro */}
      <section className="bg-[#35251e] text-white relative overflow-hidden mt-7">
        <div className="absolute -right-20 -top-24 w-72 h-72 border border-white/10 rounded-full" />
        <div className="absolute -right-8 -top-12 w-48 h-48 border border-white/10 rounded-full" />

        <div className="relative max-w-7xl mx-auto px-5 sm:px-8 py-12 sm:py-16">
          <div className="max-w-2xl">
            <p className="text-[#d9a477] text-xs sm:text-sm uppercase tracking-[3px] font-bold mb-3">
              Made fresh for you
            </p>

            <h2 className="text-3xl sm:text-4xl md:text-5xl font-bold leading-tight">
              Explore Our
              <span className="text-[#d9a477]"> Delicious Menu</span>
            </h2>

            <p className="text-[#e2d2c4] mt-4 text-sm sm:text-base leading-relaxed max-w-xl">
              Discover your favourites, choose what you love, and let us
              prepare something delicious for you.
            </p>

            <div className="flex items-center gap-2 mt-6 text-sm text-[#e2d2c4]">
              <UtensilsCrossed className="w-4 h-4 text-[#d9a477]" />
              <span>
                Browse, add your favourites and order from your table
              </span>
            </div>
          </div>
        </div>
      </section>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-9 sm:py-12 pb-8">
        {/* Filters */}
        <div className="bg-white rounded-2xl border border-[#eadfd3] shadow-sm p-4 sm:p-6 mb-9">
          <div className="flex items-center gap-2 mb-5">
            <Search className="w-5 h-5 text-[#a66a3f]" />
            <h3 className="font-bold text-lg text-[#35251e]">
              Find Your Favourite
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-semibold text-[#6d5749] mb-2">
                Search Menu
              </label>

              <input
                type="text"
                placeholder="Search dishes..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#6d5749] mb-2">
                Category
              </label>

              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className={inputClass}
              >
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category === "all" ? "All Categories" : category}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#6d5749] mb-2">
                Price Range
              </label>

              <select
                value={priceRange}
                onChange={(e) => setPriceRange(e.target.value)}
                className={inputClass}
              >
                <option value="all">All Prices</option>
                <option value="low">Under ₹200</option>
                <option value="medium">₹200 - ₹500</option>
                <option value="high">Over ₹500</option>
              </select>
            </div>
          </div>
        </div>

        {/* Menu heading */}
        <div className="flex items-end justify-between gap-3 mb-6">
          <div>
            <p className="text-xs uppercase tracking-[2px] font-bold text-[#a66a3f] mb-1">
              Our Selection
            </p>

            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#35251e]">
              Explore the Menu
            </h2>
          </div>

          <span className="text-xs sm:text-sm text-[#907c6d] font-medium">
            {filteredMenu.length} items
          </span>
        </div>

        {menuLoading && (
          <div className="py-16 text-center">
            <div className="w-10 h-10 border-4 border-[#e8d9ca] border-t-[#a66a3f] rounded-full animate-spin mx-auto mb-4" />

            <p className="text-[#806d60] font-medium">
              Loading delicious food...
            </p>
          </div>
        )}

        {!menuLoading && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredMenu.map((item, index) => (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.35,
                  delay: Math.min(index * 0.04, 0.3)
                }}
                className="group bg-white rounded-2xl overflow-hidden border border-[#eadfd3] shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300"
              >
                <div className="relative h-52 sm:h-56 overflow-hidden bg-[#f0e5d9]">
                  <img
                    src={item.image || "/placeholder-food.jpg"}
                    alt={item.name}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = "/placeholder-food.jpg";
                    }}
                  />

                  {item.category && (
                    <span className="absolute top-4 left-4 bg-[#fffaf3]/95 text-[#805438] text-xs font-bold px-3 py-2 rounded-full shadow-sm">
                      {item.category}
                    </span>
                  )}

                  {getItemQuantity(item.id) > 0 && (
                    <span className="absolute top-4 right-4 bg-green-600 text-white text-xs font-bold px-3 py-2 rounded-full shadow-md">
                      Added to cart
                    </span>
                  )}
                </div>

                <div className="p-5">
                  <h3 className="text-xl font-bold text-[#35251e] mb-2">
                    {item.name}
                  </h3>

                  <p className="text-sm text-[#907c6d] leading-relaxed min-h-10 line-clamp-2">
                    {item.description || "Freshly prepared with care."}
                  </p>

                  <div className="flex items-center justify-between gap-3 mt-5 pt-4 border-t border-[#f0e5d9]">
                    <span className="text-2xl font-extrabold text-[#a66a3f]">
                      ₹{Number(item.price || 0).toFixed(2)}
                    </span>

                    {getItemQuantity(item.id) === 0 ? (
                      <button
                        onClick={() => addToCart(item)}
                        disabled={sessionExpired}
                        className={`${primaryButton} px-5 py-3 flex items-center justify-center gap-2 text-sm shadow-sm active:scale-95 disabled:opacity-50`}
                      >
                        <Plus className="w-4 h-4" />
                        Add
                      </button>
                    ) : (
                      <div className="flex items-center gap-3 bg-[#f0e5d9] rounded-xl p-1.5 border border-[#e4d1bf]">
                        <button
                          onClick={() =>
                            updateQuantity(
                              item.id,
                              getItemQuantity(item.id) - 1
                            )
                          }
                          aria-label={`Decrease ${item.name} quantity`}
                          className="w-9 h-9 rounded-lg bg-white text-[#5d4030] flex items-center justify-center hover:bg-[#ead8c7] active:scale-90 transition"
                        >
                          <Minus className="w-4 h-4" />
                        </button>

                        <span className="min-w-5 text-center font-extrabold text-[#35251e] tabular-nums">
                          {getItemQuantity(item.id)}
                        </span>

                        <button
                          onClick={() => addToCart(item)}
                          aria-label={`Increase ${item.name} quantity`}
                          className="w-9 h-9 rounded-lg bg-[#35251e] text-white flex items-center justify-center hover:bg-[#a66a3f] active:scale-90 transition"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}

        {!menuLoading && filteredMenu.length === 0 && (
          <div className="bg-white rounded-2xl border border-[#eadfd3] p-10 text-center mt-6">
            <div className="w-16 h-16 rounded-full bg-[#f7f3ed] flex items-center justify-center mx-auto mb-4">
              <UtensilsCrossed className="w-7 h-7 text-[#a66a3f]" />
            </div>

            <h3 className="text-xl font-bold text-[#35251e]">
              {menu.length === 0 ? "Menu Coming Soon" : "No dishes found"}
            </h3>

            <p className="text-[#907c6d] mt-2 text-sm">
              {menu.length === 0
                ? "Our menu is being updated. Please check again shortly."
                : "Try changing your search or filters."}
            </p>

            {menu.length > 0 && (
              <button
                onClick={() => {
                  setSearchTerm("");
                  setSelectedCategory("all");
                  setPriceRange("all");
                }}
                className={`${primaryButton} mt-5 px-5 py-3`}
              >
                Clear Filters
              </button>
            )}
          </div>
        )}
      </main>

      {/* Mobile sticky cart bar */}
      <AnimatePresence>
        {cart.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 80 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 80 }}
            className="sm:hidden fixed bottom-0 left-0 right-0 z-40 p-3 bg-[#fffaf3]/95 backdrop-blur-md border-t border-[#eadfd3] shadow-[0_-5px_20px_rgba(53,37,30,0.10)]"
          >
            <button
              onClick={() => setShowCart(true)}
              disabled={sessionExpired}
              className="w-full bg-[#35251e] hover:bg-[#4a3025] text-white rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3 shadow-lg active:scale-[0.99] transition disabled:opacity-50"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center relative">
                  <ShoppingCart className="w-5 h-5" />

                  <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-[#d9a477] text-[#35251e] text-xs font-extrabold flex items-center justify-center">
                    {cartItemCount}
                  </span>
                </div>

                <div className="text-left">
                  <p className="font-bold text-sm">View Your Cart</p>
                  <p className="text-xs text-white/70">
                    {cartItemCount} {cartItemCount === 1 ? "item" : "items"} added
                  </p>
                </div>
              </div>

              <div className="text-right flex items-center gap-2">
                <div>
                  <p className="text-xs text-white/70">Total</p>
                  <p className="font-extrabold text-lg">
                    ₹{getCartTotal().total.toFixed(2)}
                  </p>
                </div>

                <ChevronRight className="w-5 h-5" />
              </div>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Cart modal */}
      <AnimatePresence>
        {showCart && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-[#24150f]/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50"
            onClick={() => setShowCart(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-[#fffaf3] rounded-3xl border border-[#eadfd3] shadow-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden"
            >
              <div className="flex items-center justify-between p-5 sm:p-6 border-b border-[#eadfd3]">
                <div>
                  <p className="text-xs uppercase tracking-[2px] text-[#a66a3f] font-bold">
                    Your Selection
                  </p>

                  <h2 className="text-2xl font-extrabold text-[#35251e]">
                    Your Cart
                  </h2>

                  <p className="text-xs text-[#907c6d] mt-1">
                    {cartItemCount} {cartItemCount === 1 ? "item" : "items"} in your cart
                  </p>
                </div>

                <button
                  onClick={() => setShowCart(false)}
                  aria-label="Close cart"
                  className="w-10 h-10 rounded-xl bg-[#f0e5d9] text-[#5d4030] flex items-center justify-center hover:bg-[#e8d9ca] transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 sm:p-6 overflow-y-auto flex-1">
                {cart.length === 0 ? (
                  <div className="text-center py-12">
                    <ShoppingCart className="w-12 h-12 text-[#c4ad99] mx-auto mb-4" />

                    <p className="font-bold text-[#35251e] text-lg">
                      Your cart is empty
                    </p>

                    <p className="text-[#907c6d] text-sm mt-2">
                      Add something delicious from our menu.
                    </p>

                    <button
                      onClick={() => setShowCart(false)}
                      className={`${primaryButton} mt-5 px-6 py-3`}
                    >
                      Browse Menu
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="space-y-5">
                      {cart.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-3 border-b border-[#eadfd3] pb-5"
                        >
                          <div className="w-16 h-16 rounded-xl bg-[#f0e5d9] overflow-hidden shrink-0">
                            <img
                              src={item.image || "/placeholder-food.jpg"}
                              alt={item.name}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                e.currentTarget.onerror = null;
                                e.currentTarget.src = "/placeholder-food.jpg";
                              }}
                            />
                          </div>

                          <div className="flex-1 min-w-0">
                            <h3 className="font-bold text-[#35251e] truncate">
                              {item.name}
                            </h3>

                            <p className="text-sm text-[#a66a3f] font-semibold mt-1">
                              ₹{Number(item.price || 0).toFixed(2)}
                            </p>

                            <p className="text-xs text-[#907c6d] mt-1">
                              Item total: ₹{(
                                Number(item.price || 0) * item.quantity
                              ).toFixed(2)}
                            </p>
                          </div>

                          <div className="flex flex-col items-end gap-2">
                            <div className="flex items-center gap-2 bg-[#f0e5d9] rounded-xl p-1">
                              <button
                                onClick={() =>
                                  updateQuantity(item.id, item.quantity - 1)
                                }
                                aria-label={`Decrease ${item.name} quantity`}
                                className="w-8 h-8 rounded-lg bg-white text-[#5d4030] flex items-center justify-center hover:bg-[#ead8c7] active:scale-90 transition"
                              >
                                <Minus className="w-4 h-4" />
                              </button>

                              <span className="w-6 text-center font-bold text-[#35251e] tabular-nums">
                                {item.quantity}
                              </span>

                              <button
                                onClick={() =>
                                  updateQuantity(item.id, item.quantity + 1)
                                }
                                aria-label={`Increase ${item.name} quantity`}
                                className="w-8 h-8 rounded-lg bg-[#35251e] text-white flex items-center justify-center hover:bg-[#a66a3f] active:scale-90 transition"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>

                            <button
                              onClick={() => removeFromCart(item.id)}
                              className="text-xs text-red-600 hover:text-red-800 flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="bg-white rounded-2xl border border-[#eadfd3] p-4 mt-6 space-y-3">
                      <div className="flex justify-between text-sm">
                        <span className="text-[#806d60]">Subtotal</span>
                        <span className="font-semibold text-[#35251e]">
                          ₹{getCartTotal().subtotal.toFixed(2)}
                        </span>
                      </div>

                      <div className="flex justify-between text-sm">
                        <span className="text-[#806d60]">
                          Tax ({settings.taxPercent}%)
                        </span>
                        <span className="font-semibold text-[#35251e]">
                          ₹{getCartTotal().tax.toFixed(2)}
                        </span>
                      </div>

                      <div className="border-t border-[#eadfd3] pt-3 flex justify-between text-lg font-extrabold">
                        <span className="text-[#35251e]">Total</span>
                        <span className="text-[#a66a3f]">
                          ₹{getCartTotal().total.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {cart.length > 0 && (
                <div className="p-5 sm:p-6 border-t border-[#eadfd3] bg-white">
                  <button
                    onClick={() => {
                      setShowCart(false);
                      setShowCheckout(true);
                    }}
                    disabled={sessionExpired}
                    className={`${primaryButton} w-full py-4 flex items-center justify-center gap-2 disabled:opacity-50`}
                  >
                    Proceed to Checkout
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Checkout modal */}
      <AnimatePresence>
        {showCheckout && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-[#24150f]/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50"
            onClick={() => setShowCheckout(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-[#fffaf3] rounded-3xl border border-[#eadfd3] shadow-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between p-5 sm:p-6 border-b border-[#eadfd3]">
                <div>
                  <p className="text-xs uppercase tracking-[2px] text-[#a66a3f] font-bold">
                    Almost There
                  </p>

                  <h2 className="text-2xl font-extrabold text-[#35251e]">
                    Checkout
                  </h2>
                </div>

                <button
                  onClick={() => setShowCheckout(false)}
                  aria-label="Close checkout"
                  className="w-10 h-10 rounded-xl bg-[#f0e5d9] text-[#5d4030] flex items-center justify-center hover:bg-[#e8d9ca] transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 sm:p-6">
                <button
                  onClick={() => {
                    setShowCheckout(false);
                    setShowCart(true);
                  }}
                  className="text-sm text-[#a66a3f] font-semibold flex items-center gap-1 mb-5 hover:text-[#805438]"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back to cart
                </button>

                <div className="bg-[#f0e5d9] rounded-xl p-4 mb-6 flex items-center gap-3">
                  <MapPin className="w-5 h-5 text-[#a66a3f]" />

                  <div>
                    <p className="text-xs text-[#806d60]">Your table</p>
                    <p className="font-bold text-[#35251e]">
                      Table {tableNumber}
                    </p>
                  </div>
                </div>

                <div className="space-y-4 mb-6">
                  <div>
                    <label className="block text-sm font-semibold text-[#6d5749] mb-2">
                      Your Name *
                    </label>

                    <input
                      type="text"
                      value={customerInfo.name}
                      onChange={(e) =>
                        setCustomerInfo((previous) => ({
                          ...previous,
                          name: e.target.value
                        }))
                      }
                      className={inputClass}
                      placeholder="Enter your name"
                      autoComplete="name"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-[#6d5749] mb-2">
                      Phone Number
                    </label>

                    <input
                      type="tel"
                      value={customerInfo.phone}
                      onChange={(e) =>
                        setCustomerInfo((previous) => ({
                          ...previous,
                          phone: e.target.value
                        }))
                      }
                      className={inputClass}
                      placeholder="Enter your phone number"
                      autoComplete="tel"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-[#6d5749] mb-2">
                      Email Address
                    </label>

                    <input
                      type="email"
                      value={customerInfo.email}
                      onChange={(e) =>
                        setCustomerInfo((previous) => ({
                          ...previous,
                          email: e.target.value
                        }))
                      }
                      className={inputClass}
                      placeholder="Enter your email"
                      autoComplete="email"
                    />
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-[#eadfd3] p-4 space-y-3 mb-6">
                  <h3 className="font-bold text-[#35251e] mb-2">
                    This Order's Bill
                  </h3>

                  <div className="flex justify-between text-sm">
                    <span className="text-[#806d60]">
                      Items ({cartItemCount})
                    </span>

                    <span className="font-semibold text-[#35251e]">
                      ₹{getCartTotal().subtotal.toFixed(2)}
                    </span>
                  </div>

                  <div className="flex justify-between text-sm">
                    <span className="text-[#806d60]">
                      Tax ({settings.taxPercent}%)
                    </span>

                    <span className="font-semibold text-[#35251e]">
                      ₹{getCartTotal().tax.toFixed(2)}
                    </span>
                  </div>

                  <div className="border-t border-[#eadfd3] pt-3 flex justify-between text-lg font-extrabold">
                    <span className="text-[#35251e]">Order Total</span>

                    <span className="text-[#a66a3f]">
                      ₹{getCartTotal().total.toFixed(2)}
                    </span>
                  </div>
                </div>

                <button
                  onClick={placeOrder}
                  disabled={
                    placingOrder ||
                    sessionExpired ||
                    !customerInfo.name.trim() ||
                    cart.length === 0
                  }
                  className={`${primaryButton} w-full py-4 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2`}
                >
                  {placingOrder ? (
                    <>
                      <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Placing Your Order...
                    </>
                  ) : (
                    <>
                      <CheckCircle className="w-5 h-5" />
                      Confirm & Place Order
                    </>
                  )}
                </button>

                <p className="text-xs text-center text-[#a89585] mt-4">
                  Your order will be sent directly to the café and added to
                  your table's running bill.
                </p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default CustomerMenu;
