import React, { useState, useEffect, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  collection,
  doc,
  updateDoc,
  onSnapshot,
  serverTimestamp,
  addDoc,
  getDoc,
  writeBatch
} from "firebase/firestore";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { db, auth } from "../firebaseConfig";
import {
  ShoppingCart,
  Clock,
  CheckCircle,
  XCircle,
  Bell,
  LogOut,
  User,
  Eye,
  Search,
  Filter,
  Volume2,
  VolumeX,
  X,
  Coffee,
  Package,
  ChefHat,
  Check,
  RefreshCw,
  CalendarDays,
  IndianRupee,
  ClipboardList,
  Utensils,
  AlertCircle
} from "lucide-react";
import { useNavigate } from "react-router-dom";

const FINAL_STATUSES = ["Completed", "Cancelled"];

const STATUS_OPTIONS = [
  "Pending",
  "Preparing",
  "Served",
  "Completed"
];

const StaffDashboard = () => {
  const navigate = useNavigate();

  // --------------------------------------------------
  // STATE
  // --------------------------------------------------

  const [orders, setOrders] = useState([]);
  const [notification, setNotification] = useState("");

  const [filterStatus, setFilterStatus] = useState("all");
  const [filterTable, setFilterTable] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);

  const lastOrderIdsRef = useRef(null);
  const notificationTimerRef = useRef(null);
  const soundEnabledRef = useRef(soundEnabled);

  const ordersCol = useMemo(
    () => collection(db, "orders"),
    []
  );

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // --------------------------------------------------
  // NOTIFICATION SOUND
  // --------------------------------------------------

  const initializeAudio = () => {
    const audio = new Audio("/staff.mp3");
    audio.volume = 0;

    audio.play()
      .then(() => {
        audio.pause();
        audio.currentTime = 0;
      })
      .catch(() => { });
  };

  const playNotificationSound = () => {
    if (!soundEnabledRef.current) return;

    const audio = new Audio("/staff.mp3");
    audio.volume = 1;

    audio.play().catch(() => {
      try {
        const AudioContextClass =
          window.AudioContext || window.webkitAudioContext;

        if (!AudioContextClass) return;

        const audioContext = new AudioContextClass();
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);

        oscillator.frequency.setValueAtTime(
          800,
          audioContext.currentTime
        );

        oscillator.frequency.setValueAtTime(
          600,
          audioContext.currentTime + 0.1
        );

        gainNode.gain.setValueAtTime(
          0.3,
          audioContext.currentTime
        );

        gainNode.gain.exponentialRampToValueAtTime(
          0.01,
          audioContext.currentTime + 0.3
        );

        oscillator.start();
        oscillator.stop(audioContext.currentTime + 0.3);

        oscillator.onended = () => audioContext.close();
      } catch (error) {
        console.warn("Notification sound failed:", error);
      }
    });
  };

  // --------------------------------------------------
  // ACTIVITY LOG
  // --------------------------------------------------

  const logActivity = async (action, details = {}) => {
    try {
      await addDoc(collection(db, "activityLogs"), {
        action,
        details,
        timestamp: serverTimestamp(),
        user: auth.currentUser?.email || "staff",
        userType: "staff"
      });
    } catch (error) {
      console.error("Activity logging failed:", error);
    }
  };

  // --------------------------------------------------
  // AUTHORIZATION AND ORDERS LISTENER
  // --------------------------------------------------

  useEffect(() => {
    let cancelled = false;
    let unsubscribeOrders = () => { };

    const unsubscribeAuth = onAuthStateChanged(
      auth,
      async (user) => {
        if (!user) {
          setAuthorized(false);
          setIsLoading(false);
          navigate("/StaffLogin");
          return;
        }

        try {
          const staffRef = doc(db, "staff", user.uid);
          const staffSnapshot = await getDoc(staffRef);

          if (cancelled) return;

          if (!staffSnapshot.exists()) {
            setAuthorized(false);
            setIsLoading(false);
            await signOut(auth);
            navigate("/StaffLogin");
            return;
          }

          const staffData = staffSnapshot.data();
          const role = String(
            staffData.role || ""
          ).toLowerCase();

          if (
            role !== "staff" &&
            role !== "admin" &&
            staffData.isAdmin !== true
          ) {
            setAuthorized(false);
            setIsLoading(false);
            await signOut(auth);
            navigate("/StaffLogin");
            return;
          }

          if (cancelled) return;

          setAuthorized(true);
          setIsLoading(true);

          unsubscribeOrders = onSnapshot(
            ordersCol,
            (snapshot) => {
              if (cancelled) return;

              const data = snapshot.docs.map((item) => ({
                id: item.id,
                ...item.data()
              }));

              // Detect newly created orders
              if (lastOrderIdsRef.current !== null) {
                const previousIds = lastOrderIdsRef.current;

                const newOrders = data.filter(
                  (order) => !previousIds.has(order.id)
                );

                if (newOrders.length > 0) {
                  const newestOrder = newOrders[0];

                  setNotification(
                    `New order${newestOrder.tableNumber
                      ? ` at table ${newestOrder.tableNumber}`
                      : ""
                    }`
                  );

                  playNotificationSound();

                  logActivity("new_order_notification", {
                    orderId: newestOrder.id,
                    tableNumber: newestOrder.tableNumber || null
                  });

                  if (notificationTimerRef.current) {
                    clearTimeout(notificationTimerRef.current);
                  }

                  notificationTimerRef.current = setTimeout(() => {
                    setNotification("");
                  }, 5000);
                }
              }

              lastOrderIdsRef.current = new Set(
                data.map((order) => order.id)
              );

              const toMs = (order) => {
                const timestamp =
                  order.updatedAt?.toDate?.() ||
                  order.createdAt?.toDate?.() ||
                  order.timestamp?.toDate?.() ||
                  null;

                return timestamp ? timestamp.getTime() : 0;
              };

              data.sort((a, b) => toMs(b) - toMs(a));

              setOrders(data);
              setIsLoading(false);
            },
            (error) => {
              console.error("Orders listener error:", error);
              setIsLoading(false);
            }
          );
        } catch (error) {
          console.error("Staff authorization failed:", error);

          if (!cancelled) {
            setAuthorized(false);
            setIsLoading(false);
            navigate("/StaffLogin");
          }
        }
      }
    );

    const handleFirstInteraction = () => {
      initializeAudio();

      document.removeEventListener(
        "click",
        handleFirstInteraction
      );

      document.removeEventListener(
        "touchstart",
        handleFirstInteraction
      );
    };

    document.addEventListener(
      "click",
      handleFirstInteraction
    );

    document.addEventListener(
      "touchstart",
      handleFirstInteraction
    );

    return () => {
      cancelled = true;

      unsubscribeAuth();
      unsubscribeOrders();

      document.removeEventListener(
        "click",
        handleFirstInteraction
      );

      document.removeEventListener(
        "touchstart",
        handleFirstInteraction
      );

      if (notificationTimerRef.current) {
        clearTimeout(notificationTimerRef.current);
      }
    };
  }, [navigate, ordersCol]);

  // --------------------------------------------------
  // ORDER HELPERS
  // --------------------------------------------------

  const getItems = (order) => {
    if (!order?.items) return [];

    return Array.isArray(order.items)
      ? order.items
      : Object.values(order.items);
  };

  const calculateBill = (order) => {
    const items = getItems(order);

    const calculatedSubtotal = items.reduce(
      (sum, item) =>
        sum +
        (Number(item.price) || 0) *
        (Number(item.quantity) || 0),
      0
    );

    const subtotal =
      typeof order?.subtotal === "number"
        ? order.subtotal
        : calculatedSubtotal;

    const taxPercent = Number(order?.taxPercent ?? 5);

    const calculatedTax =
      (subtotal * taxPercent) / 100;

    const tax =
      typeof order?.tax === "number"
        ? order.tax
        : calculatedTax;

    const total =
      typeof order?.total === "number"
        ? order.total
        : subtotal + tax;

    return {
      subtotal,
      taxPercent,
      tax,
      total
    };
  };

  const calculateTotal = (order) =>
    calculateBill(order).total;

  const formatTime = (timestamp) => {
    if (!timestamp) return "N/A";

    const date = timestamp?.toDate
      ? timestamp.toDate()
      : timestamp?.seconds
        ? new Date(timestamp.seconds * 1000)
        : new Date(timestamp);

    if (Number.isNaN(date.getTime())) return "N/A";

    return date.toLocaleString("en-IN");
  };

  const getStatusColor = (status) => {
    switch (status) {
      case "Pending":
        return "bg-amber-100 text-amber-800 border-amber-200";

      case "Preparing":
        return "bg-blue-100 text-blue-800 border-blue-200";

      case "Served":
        return "bg-violet-100 text-violet-800 border-violet-200";

      case "Completed":
        return "bg-stone-100 text-stone-700 border-stone-200";

      case "Cancelled":
        return "bg-red-100 text-red-800 border-red-200";

      default:
        return "bg-stone-100 text-stone-700 border-stone-200";
    }
  };

  // --------------------------------------------------
  // UPDATE INDIVIDUAL ORDER AND CUSTOMER TRACKING
  // --------------------------------------------------

  const updateOrderStatus = async (orderId, newStatus) => {
    const allowedStatuses = [
      ...STATUS_OPTIONS,
      "Cancelled"
    ];

    if (!allowedStatuses.includes(newStatus)) {
      alert("Invalid order status.");
      return;
    }

    const order = orders.find(
      (item) => item.id === orderId
    );

    if (!order) {
      alert("Order not found.");
      return;
    }

    // Do not allow changing an already completed/cancelled order.
    if (FINAL_STATUSES.includes(order.status)) {
      alert("This order is already finalized.");
      return;
    }

    try {
      const batch = writeBatch(db);

      const orderRef = doc(db, "orders", orderId);

      batch.update(orderRef, {
        status: newStatus,
        updatedAt: serverTimestamp()
      });

      // Update the public tracking document too.
      // Legacy orders without a trackingToken are still updated.
      if (order.trackingToken) {
        const trackingRef = doc(
          db,
          "orderStatus",
          order.trackingToken
        );

        const trackingSnapshot = await getDoc(trackingRef);

        if (trackingSnapshot.exists()) {
          batch.update(trackingRef, {
            status: newStatus,
            updatedAt: serverTimestamp()
          });
        }
      }

      await batch.commit();

      await logActivity(
        newStatus === "Cancelled"
          ? "order_cancelled"
          : "order_status_update",
        {
          orderId,
          newStatus,
          previousStatus: order.status,
          tableNumber: order.tableNumber || null
        }
      );

      if (selectedOrder?.id === orderId) {
        setSelectedOrder((previous) =>
          previous
            ? {
              ...previous,
              status: newStatus
            }
            : previous
        );
      }
    } catch (error) {
      console.error("Error updating order:", error);

      alert(
        `Failed to update order: ${error.message || "Check Firestore permissions."}`
      );
    }
  };

  const handleStatusChange = async (
    orderId,
    newStatus
  ) => {
    await updateOrderStatus(orderId, newStatus);
  };

  const handleCancelOrder = async (orderId) => {
    const order = orders.find(
      (item) => item.id === orderId
    );

    if (!order) {
      alert("Order not found.");
      return;
    }

    if (FINAL_STATUSES.includes(order.status)) {
      alert("This order is already finalized.");
      return;
    }

    if (
      !window.confirm(
        "Are you sure you want to cancel this order?"
      )
    ) {
      return;
    }

    await updateOrderStatus(orderId, "Cancelled");
  };

  // --------------------------------------------------
  // ORDER MODAL
  // --------------------------------------------------

  const handleViewOrder = (order) => {
    setSelectedOrder(order);
    setIsOrderModalOpen(true);
  };

  const closeOrderModal = () => {
    setIsOrderModalOpen(false);
    setSelectedOrder(null);
  };

  // --------------------------------------------------
  // FILTER ORDERS
  // --------------------------------------------------

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      const matchesStatus =
        filterStatus === "all" ||
        order.status === filterStatus;

      const matchesTable =
        !filterTable ||
        String(order.tableNumber || "")
          .toLowerCase()
          .includes(filterTable.toLowerCase());

      const matchesSearch =
        !searchTerm ||
        order.id
          .toLowerCase()
          .includes(searchTerm.toLowerCase()) ||
        String(order.customerName || "")
          .toLowerCase()
          .includes(searchTerm.toLowerCase()) ||
        String(order.tableNumber || "")
          .toLowerCase()
          .includes(searchTerm.toLowerCase()) ||
        JSON.stringify(order.items || {})
          .toLowerCase()
          .includes(searchTerm.toLowerCase());

      return (
        matchesStatus &&
        matchesTable &&
        matchesSearch
      );
    });
  }, [
    orders,
    filterStatus,
    filterTable,
    searchTerm
  ]);

  // --------------------------------------------------
  // LOGOUT
  // --------------------------------------------------

  const handleLogout = async () => {
    try {
      await logActivity("staff_logout");
      await signOut(auth);
      navigate("/StaffLogin");
    } catch (error) {
      console.error("Logout failed:", error);
      alert("Unable to log out. Please try again.");
    }
  };

  // --------------------------------------------------
  // STATISTICS
  // --------------------------------------------------

  const activeOrders = orders.filter(
    (order) => !FINAL_STATUSES.includes(order.status)
  );

  const completedOrders = orders.filter(
    (order) => order.status === "Completed"
  );

  const pendingOrders = orders.filter(
    (order) => order.status === "Pending"
  );

  const preparingOrders = orders.filter(
    (order) => order.status === "Preparing"
  );

  const servedOrders = orders.filter(
    (order) => order.status === "Served"
  );

  const stats = [
    {
      label: "Total Orders",
      value: orders.length,
      icon: ShoppingCart,
      color: "text-[#8b5e3c]",
      bg: "bg-[#f3e7da]"
    },
    {
      label: "Pending",
      value: pendingOrders.length,
      icon: Clock,
      color: "text-amber-700",
      bg: "bg-amber-50"
    },
    {
      label: "Preparing",
      value: preparingOrders.length,
      icon: ChefHat,
      color: "text-blue-700",
      bg: "bg-blue-50"
    },
    {
      label: "Served",
      value: servedOrders.length,
      icon: Utensils,
      color: "text-violet-700",
      bg: "bg-violet-50"
    }
  ];

  // --------------------------------------------------
  // LOADING / ACCESS
  // --------------------------------------------------

  if (isLoading && !authorized) {
    return (
      <div className="min-h-screen bg-[#f7f3ed] flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-[#ead8c5] border-t-[#805438] rounded-full animate-spin mx-auto" />

          <p className="text-[#806b5c] mt-4 font-medium">
            Verifying staff access...
          </p>
        </div>
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="min-h-screen bg-[#f7f3ed] flex items-center justify-center">
        <div className="bg-white rounded-2xl shadow-sm border border-[#eadfd3] p-8 text-center">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />

          <p className="text-[#493326] font-semibold">
            Access denied. Redirecting...
          </p>
        </div>
      </div>
    );
  }

  // --------------------------------------------------
  // MAIN UI
  // --------------------------------------------------

  return (
    <div className="min-h-screen bg-[#f7f3ed] text-[#35251e]">

      {/* HEADER */}
      <motion.header
        initial={{ opacity: 0, y: -15 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-[#35251e] text-white sticky top-0 z-40 shadow-lg"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-[76px]">

            <div className="flex items-center gap-3">
              <div className="w-11 h-11 bg-[#a66a3f] rounded-xl flex items-center justify-center shadow-md">
                <Coffee className="w-6 h-6 text-white" />
              </div>

              <div>
                <h1 className="text-lg sm:text-xl font-bold tracking-wide">
                  Café Management
                </h1>

                <p className="text-xs text-[#d9c2ad]">
                  Staff Dashboard
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-4">

              <div className="hidden sm:flex items-center gap-2 text-sm text-[#e5d6c8]">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Live Order Updates
              </div>

              <button
                onClick={() =>
                  setSoundEnabled((value) => !value)
                }
                className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition"
                title={
                  soundEnabled
                    ? "Disable sound"
                    : "Enable sound"
                }
              >
                {soundEnabled ? (
                  <Volume2 className="w-5 h-5 text-[#e8c29e]" />
                ) : (
                  <VolumeX className="w-5 h-5 text-red-300" />
                )}
              </button>

              <div className="relative w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center">
                <Bell className="w-5 h-5 text-[#e8c29e]" />

                {notification && (
                  <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 bg-red-400 rounded-full border-2 border-[#35251e] animate-pulse" />
                )}
              </div>

              <button
                onClick={handleLogout}
                className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl bg-[#a64b37] hover:bg-[#923d2d] text-white text-sm font-semibold transition"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">
                  Logout
                </span>
              </button>
            </div>
          </div>
        </div>
      </motion.header>

      {/* NOTIFICATION */}
      <AnimatePresence>
        {notification && (
          <motion.div
            initial={{ opacity: 0, y: -15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4"
          >
            <div className="flex items-center justify-between gap-3 bg-[#e6f3e9] border border-[#c7e2cd] text-[#28613a] px-4 py-3 rounded-xl shadow-sm">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-white flex items-center justify-center">
                  <Bell className="w-5 h-5" />
                </div>

                <div>
                  <p className="font-bold text-sm">
                    {notification}
                  </p>

                  <p className="text-xs opacity-75">
                    A new order has arrived
                  </p>
                </div>
              </div>

              <button
                onClick={() => setNotification("")}
                className="p-1 hover:bg-white/60 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-9">

        {/* INTRO */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8"
        >
          <div>
            <p className="text-sm font-semibold text-[#a66a3f] uppercase tracking-[0.18em] mb-2">
              Order Operations
            </p>

            <h2 className="text-2xl sm:text-3xl font-bold text-[#35251e]">
              Welcome to your dashboard
            </h2>

            <p className="text-sm text-[#88776b] mt-2">
              Manage incoming customer orders and update their preparation status.
            </p>
          </div>

          <div className="flex items-center gap-2 bg-white border border-[#eadfd3] rounded-xl px-4 py-3 shadow-sm">
            <CalendarDays className="w-5 h-5 text-[#a66a3f]" />

            <span className="text-sm font-semibold text-[#604738]">
              {new Date().toLocaleDateString("en-IN", {
                day: "numeric",
                month: "long",
                year: "numeric"
              })}
            </span>
          </div>
        </motion.div>

        {/* STATISTICS */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-8"
        >
          {stats.map((stat) => {
            const Icon = stat.icon;

            return (
              <motion.div
                key={stat.label}
                whileHover={{ y: -3 }}
                className="bg-white rounded-2xl border border-[#eadfd3] p-4 sm:p-5 shadow-sm"
              >
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <p className="text-xs sm:text-sm text-[#88776b] font-medium">
                      {stat.label}
                    </p>

                    <p className="text-2xl sm:text-3xl font-bold text-[#35251e] mt-2">
                      {stat.value}
                    </p>
                  </div>

                  <div className={`w-10 h-10 sm:w-12 sm:h-12 rounded-xl ${stat.bg} flex items-center justify-center`}>
                    <Icon className={`w-5 h-5 sm:w-6 sm:h-6 ${stat.color}`} />
                  </div>
                </div>
              </motion.div>
            );
          })}
        </motion.div>

        {/* QUICK OVERVIEW */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">

          <div className="bg-[#493326] rounded-2xl p-5 sm:p-6 text-white shadow-sm relative overflow-hidden">
            <div className="relative z-10">
              <p className="text-sm text-[#dfc6b0]">
                Active Orders
              </p>

              <h3 className="text-3xl font-bold mt-2">
                {activeOrders.length}
              </h3>

              <p className="text-xs text-[#dfc6b0] mt-2">
                Orders being processed
              </p>
            </div>

            <Coffee className="absolute -right-3 -bottom-5 w-28 h-28 text-white/10" />
          </div>

          <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#eadfd3] shadow-sm">
            <div className="flex justify-between items-center">
              <div>
                <p className="text-sm text-[#88776b]">
                  Completed Orders
                </p>

                <h3 className="text-3xl font-bold text-[#35251e] mt-2">
                  {completedOrders.length}
                </h3>

                <p className="text-xs text-[#88776b] mt-2">
                  Successfully completed
                </p>
              </div>

              <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center">
                <CheckCircle className="w-6 h-6 text-emerald-700" />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#eadfd3] shadow-sm">
            <div className="flex justify-between items-center">
              <div>
                <p className="text-sm text-[#88776b]">
                  Cancelled Orders
                </p>

                <h3 className="text-3xl font-bold text-[#35251e] mt-2">
                  {orders.filter(
                    (order) => order.status === "Cancelled"
                  ).length}
                </h3>

                <p className="text-xs text-[#88776b] mt-2">
                  Orders cancelled
                </p>
              </div>

              <div className="w-12 h-12 rounded-xl bg-red-50 flex items-center justify-center">
                <XCircle className="w-6 h-6 text-red-600" />
              </div>
            </div>
          </div>
        </div>

        {/* ORDER FILTERS */}
        <motion.section
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12 }}
          className="bg-white rounded-2xl border border-[#eadfd3] shadow-sm p-4 sm:p-6 mb-8"
        >
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-[#f3e7da] rounded-xl flex items-center justify-center">
                <Filter className="w-5 h-5 text-[#8b5e3c]" />
              </div>

              <div>
                <h3 className="font-bold text-[#35251e]">
                  Filter Orders
                </h3>

                <p className="text-xs text-[#958477]">
                  Find individual customer orders quickly
                </p>
              </div>
            </div>

            <button
              onClick={() => {
                setSearchTerm("");
                setFilterStatus("all");
                setFilterTable("");
              }}
              className="text-xs font-semibold text-[#a66a3f] hover:text-[#75482d]"
            >
              Reset filters
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">

            <div>
              <label className="block text-xs font-semibold text-[#725b4b] mb-2">
                Search orders
              </label>

              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#a18d7c]" />

                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) =>
                    setSearchTerm(e.target.value)
                  }
                  placeholder="Order ID, customer or item..."
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-[#e8ddd1] bg-[#fcfaf7] text-sm text-[#35251e] outline-none focus:border-[#a66a3f] focus:ring-2 focus:ring-[#a66a3f]/10 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#725b4b] mb-2">
                Order status
              </label>

              <select
                value={filterStatus}
                onChange={(e) =>
                  setFilterStatus(e.target.value)
                }
                className="w-full px-4 py-3 rounded-xl border border-[#e8ddd1] bg-[#fcfaf7] text-sm text-[#35251e] outline-none focus:border-[#a66a3f]"
              >
                <option value="all">All Status</option>

                {[
                  ...STATUS_OPTIONS,
                  "Cancelled"
                ].map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#725b4b] mb-2">
                Table number
              </label>

              <input
                type="text"
                value={filterTable}
                onChange={(e) =>
                  setFilterTable(e.target.value)
                }
                placeholder="Example: T1, T2"
                className="w-full px-4 py-3 rounded-xl border border-[#e8ddd1] bg-[#fcfaf7] text-sm text-[#35251e] outline-none focus:border-[#a66a3f] focus:ring-2 focus:ring-[#a66a3f]/10 transition"
              />
            </div>
          </div>
        </motion.section>

        {/* INDIVIDUAL ORDERS */}
        <motion.section
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.16 }}
          className="bg-white rounded-2xl border border-[#eadfd3] shadow-sm overflow-hidden"
        >
          <div className="p-4 sm:p-6 border-b border-[#eee5dc] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-[#f3e7da] rounded-xl flex items-center justify-center">
                <ClipboardList className="w-5 h-5 text-[#8b5e3c]" />
              </div>

              <div>
                <h3 className="font-bold text-lg text-[#35251e]">
                  Individual Customer Orders
                </h3>

                <p className="text-xs text-[#958477]">
                  {filteredOrders.length} orders displayed
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs font-semibold text-[#6c594a] bg-[#f7f3ed] px-3 py-2 rounded-lg">
              <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
              Real-time updates
            </div>
          </div>

          {isLoading ? (
            <div className="p-12 text-center">
              <div className="w-9 h-9 border-4 border-[#ead8c5] border-t-[#805438] rounded-full animate-spin mx-auto" />

              <p className="text-sm text-[#88776b] mt-4">
                Loading orders...
              </p>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="p-12 text-center">
              <div className="w-16 h-16 rounded-2xl bg-[#f7f3ed] flex items-center justify-center mx-auto mb-4">
                <ShoppingCart className="w-8 h-8 text-[#b7a594]" />
              </div>

              <h4 className="font-bold text-[#493326]">
                No orders found
              </h4>

              <p className="text-sm text-[#958477] mt-2">
                Try changing your filters or wait for a new order.
              </p>
            </div>
          ) : (
            <>
              {/* MOBILE CARDS */}
              <div className="block lg:hidden divide-y divide-[#eee5dc]">
                {filteredOrders.map((order) => (
                  <motion.div
                    key={order.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="p-4 sm:p-5"
                  >
                    <div className="flex justify-between items-start gap-3 mb-4">
                      <div>
                        <p className="font-bold text-[#35251e]">
                          Order #{order.id.slice(-6)}
                        </p>

                        <p className="text-xs text-[#958477] mt-1">
                          Table {order.tableNumber || "N/A"}
                        </p>
                      </div>

                      <span className={`px-3 py-1.5 rounded-full border text-xs font-bold ${getStatusColor(order.status)}`}>
                        {order.status || "Unknown"}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 mb-4">
                      <div className="bg-[#faf7f2] rounded-xl p-3">
                        <p className="text-xs text-[#958477]">
                          Customer
                        </p>

                        <p className="font-semibold text-sm text-[#493326] mt-1 truncate">
                          {order.customerName || "N/A"}
                        </p>
                      </div>

                      <div className="bg-[#faf7f2] rounded-xl p-3">
                        <p className="text-xs text-[#958477]">
                          Items
                        </p>

                        <p className="font-semibold text-sm text-[#493326] mt-1">
                          {getItems(order).length} item types
                        </p>
                      </div>

                      <div className="bg-[#faf7f2] rounded-xl p-3">
                        <p className="text-xs text-[#958477]">
                          Total amount
                        </p>

                        <p className="font-bold text-sm text-[#8b5e3c] mt-1">
                          ₹{calculateTotal(order).toFixed(2)}
                        </p>
                      </div>

                      <div className="bg-[#faf7f2] rounded-xl p-3">
                        <p className="text-xs text-[#958477]">
                          Order time
                        </p>

                        <p className="font-semibold text-xs text-[#493326] mt-1">
                          {formatTime(order.createdAt || order.timestamp)}
                        </p>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => handleViewOrder(order)}
                        className="flex-1 flex justify-center items-center gap-2 px-3 py-2.5 bg-[#493326] hover:bg-[#35251e] text-white rounded-xl text-sm font-semibold transition"
                      >
                        <Eye className="w-4 h-4" />
                        View Details
                      </button>

                      {!FINAL_STATUSES.includes(order.status) && (
                        <>
                          <select
                            value={order.status || "Pending"}
                            onChange={(e) =>
                              handleStatusChange(
                                order.id,
                                e.target.value
                              )
                            }
                            className="flex-1 min-w-0 px-2 py-2.5 bg-[#f7f3ed] border border-[#e8ddd1] rounded-xl text-[#493326] text-xs font-semibold"
                          >
                            {STATUS_OPTIONS.map((status) => (
                              <option key={status} value={status}>
                                {status}
                              </option>
                            ))}
                          </select>

                          <button
                            onClick={() =>
                              handleCancelOrder(order.id)
                            }
                            title="Cancel order"
                            className="px-3 py-2.5 bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 rounded-xl transition"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </motion.div>
                ))}
              </div>

              {/* DESKTOP TABLE */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-[#faf7f2]">
                    <tr>
                      {[
                        "Order ID",
                        "Table",
                        "Customer",
                        "Items",
                        "Total",
                        "Status",
                        "Time",
                        "Actions"
                      ].map((heading) => (
                        <th
                          key={heading}
                          className="px-5 py-4 text-[11px] font-bold text-[#88776b] uppercase tracking-wider whitespace-nowrap"
                        >
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[#f0e8df]">
                    {filteredOrders.map((order) => (
                      <motion.tr
                        key={order.id}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="hover:bg-[#fdfbf8] transition"
                      >
                        <td className="px-5 py-4 text-sm font-bold text-[#493326] whitespace-nowrap">
                          #{order.id.slice(-6)}
                        </td>

                        <td className="px-5 py-4">
                          <span className="px-3 py-1.5 bg-[#f3e7da] text-[#805438] rounded-lg text-xs font-bold">
                            {order.tableNumber || "N/A"}
                          </span>
                        </td>

                        <td className="px-5 py-4 text-sm text-[#604c3e]">
                          {order.customerName || "N/A"}
                        </td>

                        <td className="px-5 py-4 text-sm text-[#604c3e]">
                          {getItems(order).length} item types
                        </td>

                        <td className="px-5 py-4 text-sm font-bold text-[#8b5e3c] whitespace-nowrap">
                          ₹{calculateTotal(order).toFixed(2)}
                        </td>

                        <td className="px-5 py-4">
                          <span className={`px-3 py-1.5 rounded-full border text-xs font-bold whitespace-nowrap ${getStatusColor(order.status)}`}>
                            {order.status || "Unknown"}
                          </span>
                        </td>

                        <td className="px-5 py-4 text-xs text-[#88776b] whitespace-nowrap">
                          {formatTime(order.createdAt || order.timestamp)}
                        </td>

                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleViewOrder(order)}
                              className="p-2 bg-[#f3e7da] hover:bg-[#ead8c5] text-[#805438] rounded-lg transition"
                              title="View order"
                            >
                              <Eye className="w-4 h-4" />
                            </button>

                            {!FINAL_STATUSES.includes(order.status) && (
                              <>
                                <select
                                  value={order.status || "Pending"}
                                  onChange={(e) =>
                                    handleStatusChange(
                                      order.id,
                                      e.target.value
                                    )
                                  }
                                  className="max-w-[125px] px-2 py-2 bg-[#faf7f2] border border-[#e8ddd1] rounded-lg text-xs text-[#493326]"
                                >
                                  {STATUS_OPTIONS.map((status) => (
                                    <option key={status} value={status}>
                                      {status}
                                    </option>
                                  ))}
                                </select>

                                <button
                                  onClick={() =>
                                    handleCancelOrder(order.id)
                                  }
                                  className="p-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg transition"
                                  title="Cancel order"
                                >
                                  <XCircle className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </motion.tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </motion.section>
      </main>

      {/* INDIVIDUAL ORDER MODAL */}
      <AnimatePresence>
        {isOrderModalOpen && selectedOrder && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#21150f]/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
            onClick={closeOrderModal}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-[#fffdf9] rounded-2xl sm:rounded-3xl shadow-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* MODAL HEADER */}
              <div className="bg-[#493326] px-5 sm:px-7 py-5 sm:py-6 text-white rounded-t-2xl sm:rounded-t-3xl">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-[#dfc6b0] font-semibold">
                      Individual Order
                    </p>

                    <h3 className="text-xl sm:text-2xl font-bold mt-2">
                      Order #{selectedOrder.id.slice(-6)}
                    </h3>

                    <p className="text-sm text-[#dfc6b0] mt-1">
                      Table {selectedOrder.tableNumber || "N/A"}
                    </p>
                  </div>

                  <button
                    onClick={closeOrderModal}
                    className="p-2 rounded-xl bg-white/10 hover:bg-white/20 transition"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="p-5 sm:p-7 space-y-6">

                {/* CUSTOMER INFORMATION */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-[#f7f3ed] rounded-xl p-4">
                    <div className="flex items-center gap-2 text-[#a66a3f] mb-2">
                      <User className="w-4 h-4" />

                      <span className="text-xs font-semibold">
                        Customer
                      </span>
                    </div>

                    <p className="text-sm font-bold text-[#493326] break-words">
                      {selectedOrder.customerName || "N/A"}
                    </p>
                  </div>

                  <div className="bg-[#f7f3ed] rounded-xl p-4">
                    <div className="flex items-center gap-2 text-[#a66a3f] mb-2">
                      <Package className="w-4 h-4" />

                      <span className="text-xs font-semibold">
                        Table
                      </span>
                    </div>

                    <p className="text-sm font-bold text-[#493326]">
                      {selectedOrder.tableNumber || "N/A"}
                    </p>
                  </div>

                  <div className="bg-[#f7f3ed] rounded-xl p-4">
                    <div className="flex items-center gap-2 text-[#a66a3f] mb-2">
                      <Clock className="w-4 h-4" />

                      <span className="text-xs font-semibold">
                        Order Time
                      </span>
                    </div>

                    <p className="text-xs font-semibold text-[#493326]">
                      {formatTime(
                        selectedOrder.createdAt ||
                        selectedOrder.timestamp
                      )}
                    </p>
                  </div>

                  <div className="bg-[#f7f3ed] rounded-xl p-4">
                    <div className="flex items-center gap-2 text-[#a66a3f] mb-2">
                      <RefreshCw className="w-4 h-4" />

                      <span className="text-xs font-semibold">
                        Last Updated
                      </span>
                    </div>

                    <p className="text-xs font-semibold text-[#493326]">
                      {formatTime(selectedOrder.updatedAt)}
                    </p>
                  </div>
                </div>

                {/* CURRENT STATUS */}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-bold text-[#493326]">
                    Current Status
                  </span>

                  <span className={`px-3 py-1.5 rounded-full border text-xs font-bold ${getStatusColor(selectedOrder.status)}`}>
                    {selectedOrder.status || "N/A"}
                  </span>
                </div>

                {/* ITEMS */}
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <Utensils className="w-5 h-5 text-[#a66a3f]" />

                    <h4 className="font-bold text-[#493326]">
                      Items Ordered
                    </h4>
                  </div>

                  <div className="space-y-2">
                    {getItems(selectedOrder).length > 0 ? (
                      getItems(selectedOrder).map(
                        (item, index) => (
                          <div
                            key={item.id || index}
                            className="flex items-center justify-between gap-3 p-3 sm:p-4 bg-[#faf7f2] rounded-xl border border-[#eee5dc]"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#493326]">
                                {item.name || "Unknown Item"}
                              </p>

                              <p className="text-xs text-[#958477] mt-1">
                                Quantity: {item.quantity || 0}
                              </p>
                            </div>

                            <p className="text-sm font-bold text-[#8b5e3c] whitespace-nowrap">
                              ₹{(
                                (Number(item.price) || 0) *
                                (Number(item.quantity) || 0)
                              ).toFixed(2)}
                            </p>
                          </div>
                        )
                      )
                    ) : (
                      <p className="text-sm text-[#958477]">
                        No items found
                      </p>
                    )}
                  </div>
                </div>

                {/* INDIVIDUAL CHECKOUT BILL */}
                <div className="bg-[#f7f3ed] rounded-2xl p-4 sm:p-5">
                  {(() => {
                    const bill = calculateBill(selectedOrder);

                    return (
                      <>
                        <div className="flex items-center gap-2 mb-4">
                          <IndianRupee className="w-5 h-5 text-[#a66a3f]" />

                          <h4 className="font-bold text-[#493326]">
                            Individual Checkout Bill
                          </h4>
                        </div>

                        <div className="space-y-3 text-sm">
                          <div className="flex justify-between text-[#806b5c]">
                            <span>Subtotal</span>

                            <span>
                              ₹{bill.subtotal.toFixed(2)}
                            </span>
                          </div>

                          <div className="flex justify-between text-[#806b5c]">
                            <span>
                              Tax ({bill.taxPercent}%)
                            </span>

                            <span>
                              ₹{bill.tax.toFixed(2)}
                            </span>
                          </div>

                          <div className="border-t border-[#e3d5c6] pt-3 flex justify-between items-center">
                            <span className="font-bold text-[#493326]">
                              Order Total
                            </span>

                            <span className="text-xl font-bold text-[#8b5e3c]">
                              ₹{bill.total.toFixed(2)}
                            </span>
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </div>

                {/* STATUS CONTROLS */}
                {!FINAL_STATUSES.includes(selectedOrder.status) && (
                  <div className="space-y-3">
                    <label className="block text-xs font-bold text-[#725b4b]">
                      Update Order Status
                    </label>

                    <select
                      value={selectedOrder.status || "Pending"}
                      onChange={(e) => {
                        const newStatus = e.target.value;

                        handleStatusChange(
                          selectedOrder.id,
                          newStatus
                        );

                        closeOrderModal();
                      }}
                      className="w-full px-4 py-3 bg-white border border-[#e8ddd1] rounded-xl text-sm font-semibold text-[#493326] outline-none focus:border-[#a66a3f]"
                    >
                      {STATUS_OPTIONS.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>

                    <button
                      onClick={() => {
                        const orderId = selectedOrder.id;
                        closeOrderModal();
                        handleCancelOrder(orderId);
                      }}
                      className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl text-sm font-bold transition"
                    >
                      <XCircle className="w-4 h-4" />
                      Cancel Order
                    </button>
                  </div>
                )}

                {FINAL_STATUSES.includes(selectedOrder.status) && (
                  <div className="flex items-center gap-2 p-4 bg-[#f7f3ed] rounded-xl text-sm text-[#725b4b]">
                    <Check className="w-5 h-5 text-emerald-700" />

                    This order is no longer active.
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FOOTER */}
      <footer className="border-t border-[#e8ddd1] mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#604738]">
            <Coffee className="w-4 h-4 text-[#a66a3f]" />
            Café Management
          </div>

          <p className="text-xs text-[#a18d7c]">
            Staff Order Management
          </p>
        </div>
      </footer>
    </div>
  );
};

export default StaffDashboard;