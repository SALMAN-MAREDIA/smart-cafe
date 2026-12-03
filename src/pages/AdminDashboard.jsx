import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { db, app, auth } from "../firebaseConfig";

import {
  collection,
  doc,
  updateDoc,
  onSnapshot,
  addDoc,
  deleteDoc,
  serverTimestamp,
  setDoc,
  getDoc,
  getDocs,
  writeBatch,
  runTransaction,
} from "firebase/firestore";

import {
  createUserWithEmailAndPassword,
  getAuth,
  signOut,
  onAuthStateChanged,
} from "firebase/auth";

import { initializeApp, deleteApp } from "firebase/app";
import { generateOrderBillPDF } from "../utils/pdf";
import QRCodeGenerator from "../components/QRCodeGenerator";

const FINAL_STATUSES = ["Completed", "Cancelled"];
const TABLES = ["T1", "T2", "T3", "T4", "T5"];

export default function AdminDashboard() {
  const navigate = useNavigate();

  const [authorized, setAuthorized] = useState(false);
  const [activeTab, setActiveTab] = useState("orders");

  const [orders, setOrders] = useState([]);
  const [menu, setMenu] = useState([]);
  const [staff, setStaff] = useState([]);
  const [tableSessions, setTableSessions] = useState([]);

  const [isMenuModalOpen, setIsMenuModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);

  const [menuForm, setMenuForm] = useState({
    name: "",
    description: "",
    price: "",
    category: "",
    image: "",
    available: true,
  });

  const [filterTable, setFilterTable] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");

  const [settings, setSettings] = useState({
    taxPercent: 5,
    restaurantName: "Smart Café",
    logoURL: "",
    contact: "",
    address: "",
    phone: "",
  });

  const [savingSettings, setSavingSettings] = useState(false);
  const [isEditingSettings, setIsEditingSettings] = useState(false);

  const [staffForm, setStaffForm] = useState({
    email: "",
    password: "",
    role: "staff",
    name: "",
  });

  const [reportRange, setReportRange] = useState({
    from: "",
    to: "",
  });

  const [notification, setNotification] = useState("");
  const [selectedOrders, setSelectedOrders] = useState(new Set());

  const [closingSessionId, setClosingSessionId] = useState(null);
  const [startingTable, setStartingTable] = useState(null);

  const lastOrderIdsRef = useRef(null);
  const notificationTimerRef = useRef(null);
  const editingSettingsRef = useRef(false);

  const ordersCol = useMemo(() => collection(db, "orders"), []);
  const menuCol = useMemo(() => collection(db, "menu"), []);
  const settingsDocRef = useMemo(() => doc(db, "settings", "app"), []);
  const staffCol = useMemo(() => collection(db, "staff"), []);
  const sessionsCol = useMemo(
    () => collection(db, "tableSessions"),
    []
  );

  useEffect(() => {
    editingSettingsRef.current = isEditingSettings;
  }, [isEditingSettings]);

  // --------------------------------------------------
  // AUTHENTICATION
  // --------------------------------------------------

  useEffect(() => {
    let cancelled = false;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        if (!cancelled) {
          setAuthorized(false);
          navigate("/AdminLogin", { replace: true });
        }
        return;
      }

      try {
        const staffSnap = await getDoc(doc(db, "staff", user.uid));

        if (cancelled) return;

        const data = staffSnap.exists() ? staffSnap.data() : {};
        const role = String(data.role || "").toLowerCase();

        if (role !== "admin" && data.isAdmin !== true) {
          setAuthorized(false);
          navigate("/", { replace: true });
          return;
        }

        setAuthorized(true);
      } catch (error) {
        console.error("Admin authorization failed:", error);

        if (!cancelled) {
          setAuthorized(false);
          navigate("/", { replace: true });
        }
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [navigate]);

  // --------------------------------------------------
  // INITIALIZE SETTINGS
  // --------------------------------------------------

  useEffect(() => {
    if (!authorized) return;

    const initializeSettings = async () => {
      try {
        const settingsSnap = await getDoc(settingsDocRef);

        if (!settingsSnap.exists()) {
          await setDoc(settingsDocRef, {
            taxPercent: 5,
            restaurantName: "Smart Café",
            logoURL: "",
            contact: "",
            address: "",
            phone: "",
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        console.error("Settings initialization failed:", error);
      }
    };

    initializeSettings();
  }, [authorized, settingsDocRef]);

  // --------------------------------------------------
  // REALTIME LISTENERS
  // --------------------------------------------------

  useEffect(() => {
    if (!authorized) return;

    const unsubOrders = onSnapshot(
      ordersCol,
      (snap) => {
        const data = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));

        const incomingIds = new Set(data.map((order) => order.id));

        if (lastOrderIdsRef.current !== null) {
          const newOrder = data.find(
            (order) => !lastOrderIdsRef.current.has(order.id)
          );

          if (newOrder) {
            setNotification(
              `New order${newOrder.tableNumber
                ? ` at table ${newOrder.tableNumber}`
                : ""
              }`
            );

            if (notificationTimerRef.current) {
              clearTimeout(notificationTimerRef.current);
            }

            notificationTimerRef.current = setTimeout(() => {
              setNotification("");
            }, 3000);
          }
        }

        lastOrderIdsRef.current = incomingIds;

        const toMs = (order) => {
          const date =
            order.updatedAt?.toDate?.() ||
            order.timestamp?.toDate?.() ||
            order.createdAt?.toDate?.() ||
            null;

          return date ? date.getTime() : 0;
        };

        const nonCompleted = data.filter(
          (order) =>
            String(order.status || "").toLowerCase() !== "completed"
        );

        const completed = data.filter(
          (order) =>
            String(order.status || "").toLowerCase() === "completed"
        );

        nonCompleted.sort((a, b) => toMs(b) - toMs(a));
        completed.sort((a, b) => toMs(b) - toMs(a));

        setOrders([...nonCompleted, ...completed]);
      },
      (error) => {
        console.error("Orders listener error:", error);
        alert("Error loading orders: " + error.message);
      }
    );

    const unsubMenu = onSnapshot(
      menuCol,
      (snap) => {
        setMenu(
          snap.docs.map((d) => ({
            id: d.id,
            ...d.data(),
          }))
        );
      },
      (error) => console.error("Menu listener error:", error)
    );

    const unsubSettings = onSnapshot(
      settingsDocRef,
      (snap) => {
        if (!snap.exists() || editingSettingsRef.current) return;

        const data = snap.data();

        setSettings({
          taxPercent:
            typeof data.taxPercent === "number" ? data.taxPercent : 5,
          restaurantName: data.restaurantName || "Smart Café",
          logoURL: data.logoURL || "",
          contact: data.contact || "",
          address: data.address || "",
          phone: data.phone || "",
        });
      },
      (error) => console.error("Settings listener error:", error)
    );

    const unsubStaff = onSnapshot(
      staffCol,
      (snap) => {
        setStaff(
          snap.docs.map((d) => ({
            id: d.id,
            ...d.data(),
          }))
        );
      },
      (error) => console.error("Staff listener error:", error)
    );

    const unsubSessions = onSnapshot(
      sessionsCol,
      (snap) => {
        setTableSessions(
          snap.docs.map((d) => ({
            id: d.id,
            ...d.data(),
          }))
        );
      },
      (error) => {
        console.error("Table sessions listener error:", error);
        alert("Error loading table sessions: " + error.message);
      }
    );

    return () => {
      unsubOrders();
      unsubMenu();
      unsubSettings();
      unsubStaff();
      unsubSessions();

      if (notificationTimerRef.current) {
        clearTimeout(notificationTimerRef.current);
      }
    };
  }, [
    authorized,
    ordersCol,
    menuCol,
    settingsDocRef,
    staffCol,
    sessionsCol,
  ]);

  // --------------------------------------------------
  // ACTIVITY LOGS
  // --------------------------------------------------

  const logActivity = async (action, details) => {
    try {
      await addDoc(collection(db, "activityLogs"), {
        action,
        details,
        userId: auth.currentUser?.uid || null,
        timestamp: serverTimestamp(),
      });
    } catch (error) {
      console.warn("Activity log failed:", error);
    }
  };

  // --------------------------------------------------
  // DATE HELPERS
  // --------------------------------------------------

  const getOrderDate = (order) => {
    return (
      order.timestamp?.toDate?.() ||
      order.createdAt?.toDate?.() ||
      order.updatedAt?.toDate?.() ||
      null
    );
  };

  // --------------------------------------------------
  // TABLE SESSION HELPERS
  // --------------------------------------------------

  const getOrdersForSession = (tableNumber, sessionId) => {
    return orders.filter(
      (order) =>
        order.tableNumber === tableNumber &&
        order.sessionId === sessionId
    );
  };

  const getSessionOrderState = (session) => {
    const sessionOrders = getOrdersForSession(
      session.tableNumber || session.id,
      session.sessionId
    );

    const allFinalized =
      sessionOrders.length > 0 &&
      sessionOrders.every((order) =>
        FINAL_STATUSES.includes(order.status)
      );

    return {
      orders: sessionOrders,
      orderCount: sessionOrders.length,
      allFinalized,
      canClose: allFinalized,
    };
  };

  const activeTableSessions = useMemo(
    () =>
      tableSessions
        .filter((session) => session.active === true)
        .sort((a, b) =>
          String(a.tableNumber || a.id).localeCompare(
            String(b.tableNumber || b.id)
          )
        ),
    [tableSessions]
  );

  const getActiveSessionForTable = (tableNumber) =>
    activeTableSessions.find(
      (session) =>
        (session.tableNumber || session.id) === tableNumber
    );

  // --------------------------------------------------
  // START TABLE SESSION
  // --------------------------------------------------


  const handleStartTableSession = async (tableNumber) => {
    if (!auth.currentUser) {
      alert("Please log in as admin first.");
      return;
    }

    if (getActiveSessionForTable(tableNumber)) {
      alert(`${tableNumber} already has an active session.`);
      return;
    }

    setStartingTable(tableNumber);

    try {
      // Find the existing permanent QR token.
      const tokenSnapshot = await getDocs(
        collection(db, "tableTokens")
      );

      const matchingToken = tokenSnapshot.docs.find((tokenDoc) => {
        const data = tokenDoc.data();

        return (
          data.tableNumber === tableNumber &&
          data.active === true
        );
      });

      if (!matchingToken) {
        throw new Error(
          `No active QR token found for ${tableNumber}. Generate its permanent QR code first.`
        );
      }

      const tableToken = matchingToken.id;
      const sessionRef = doc(db, "tableSessions", tableNumber);

      const sessionId =
        typeof crypto !== "undefined" &&
          typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

      await runTransaction(db, async (transaction) => {
        const existingSessionSnap = await transaction.get(sessionRef);

        if (
          existingSessionSnap.exists() &&
          existingSessionSnap.data().active === true
        ) {
          throw new Error(
            `${tableNumber} already has an active session.`
          );
        }

        const sessionData = {
          sessionId,
          tableNumber,
          tableToken,
          active: true,
          startedAt: serverTimestamp(),
          closedAt: null,
        };

        if (existingSessionSnap.exists()) {
          transaction.update(sessionRef, sessionData);
        } else {
          transaction.set(sessionRef, sessionData);
        }
      });

      await logActivity("table_session_started", {
        tableNumber,
        sessionId,
      });

      alert(
        `Session started successfully for ${tableNumber}.\nCustomers can now scan the QR code and place orders.`
      );
    } catch (error) {
      console.error("Could not start table session:", error);

      alert(
        error.message ||
        "Could not start table session. Check Firestore permissions."
      );
    } finally {
      setStartingTable(null);
    }
  };


  // --------------------------------------------------
  // MARK AS PAID AND CLOSE SESSION
  // --------------------------------------------------

  const handleCloseTableSession = async (session) => {
    const tableNumber = session.tableNumber || session.id;
    const sessionId = session.sessionId;

    if (!sessionId) {
      alert("This table session has no valid session ID.");
      return;
    }

    const sessionOrders = getOrdersForSession(tableNumber, sessionId);

    if (sessionOrders.length === 0) {
      alert("There are no orders in this session.");
      return;
    }

    const unfinishedOrders = sessionOrders.filter(
      (order) => !FINAL_STATUSES.includes(order.status)
    );

    if (unfinishedOrders.length > 0) {
      alert(
        `Cannot close ${tableNumber}. There are ${unfinishedOrders.length} unfinished order(s). Complete or cancel them first.`
      );
      return;
    }

    const combinedBill = getSessionBill(sessionOrders[0]);
    const payableAmount = combinedBill
      ? Number(combinedBill.total || 0)
      : 0;

    const confirmationMessage =
      payableAmount > 0
        ? `Confirm that payment of ₹${payableAmount.toFixed(
          2
        )} has actually been received for ${tableNumber}?\n\nThis will mark the session as PAID and close it.`
        : `There is no payable completed order in this session.\n\nClose ${tableNumber} without recording payment?`;

    if (!confirm(confirmationMessage)) return;

    setClosingSessionId(sessionId);

    try {
      const sessionRef = doc(db, "tableSessions", tableNumber);

      await runTransaction(db, async (transaction) => {
        const currentSessionSnap = await transaction.get(sessionRef);

        if (!currentSessionSnap.exists()) {
          throw new Error("Table session no longer exists.");
        }

        const currentSession = currentSessionSnap.data();

        if (currentSession.active !== true) {
          throw new Error("This table session is already closed.");
        }

        if (currentSession.sessionId !== sessionId) {
          throw new Error(
            "The table now has a different session. Refresh and try again."
          );
        }

        // Re-read the latest order records before closing.
        const latestOrders = [];

        for (const order of sessionOrders) {
          const orderRef = doc(db, "orders", order.id);
          const orderSnap = await transaction.get(orderRef);

          if (!orderSnap.exists()) {
            throw new Error(
              `Order ${order.id} no longer exists. Refresh the dashboard.`
            );
          }

          latestOrders.push({
            id: orderSnap.id,
            ...orderSnap.data(),
          });
        }

        const unfinishedLatest = latestOrders.filter(
          (order) => !FINAL_STATUSES.includes(order.status)
        );

        if (unfinishedLatest.length > 0) {
          throw new Error(
            "An order is no longer finalized. Refresh and complete all orders first."
          );
        }

        const latestBillableOrders = latestOrders.filter(
          (order) => order.status === "Completed"
        );

        let latestTotal = 0;

        latestBillableOrders.forEach((order) => {
          const items = Array.isArray(order.items) ? order.items : [];

          const subtotal = Number.isFinite(Number(order.subtotal))
            ? Number(order.subtotal)
            : items.reduce(
              (sum, item) =>
                sum +
                Number(item?.price || 0) *
                Number(item?.quantity || 1),
              0
            );

          const tax = Number.isFinite(Number(order.tax))
            ? Number(order.tax)
            : subtotal *
            (Number(order.taxPercent ?? settings.taxPercent ?? 0) /
              100);

          const total = Number.isFinite(Number(order.total))
            ? Number(order.total)
            : subtotal + tax;

          latestTotal += total;
        });

        if (
          latestTotal > 0 &&
          Math.abs(latestTotal - payableAmount) > 0.01
        ) {
          throw new Error(
            "The bill changed while you were confirming payment. Refresh and generate the combined bill again."
          );
        }

        transaction.update(sessionRef, {
          active: false,
          closedAt: serverTimestamp(),
          paymentStatus:
            latestTotal > 0 ? "paid" : "not_required",
          paidAt: latestTotal > 0 ? serverTimestamp() : null,
          paidAmount: latestTotal,
          closedBy: auth.currentUser?.uid || null,
        });
      });

      await logActivity("table_session_paid_and_closed", {
        tableNumber,
        sessionId,
        orderCount: sessionOrders.length,
        paidAmount: payableAmount,
        paymentStatus:
          payableAmount > 0 ? "paid" : "not_required",
      });

      alert(
        payableAmount > 0
          ? `${tableNumber} marked as PAID and session closed successfully.\nAmount: ₹${payableAmount.toFixed(
            2
          )}`
          : `${tableNumber} session closed. No payment was required.`
      );
    } catch (error) {
      console.error("Failed to close table session:", error);
      alert(error.message || "Could not close table session.");
    } finally {
      setClosingSessionId(null);
    }
  };

  // --------------------------------------------------
  // UPDATE ORDER AND CUSTOMER PUBLIC STATUS
  // --------------------------------------------------

  const updateOrderAndPublicStatus = async (orderId, newStatus) => {
    const orderRef = doc(db, "orders", orderId);

    await runTransaction(db, async (transaction) => {
      // 1. Read the order first.
      const orderSnap = await transaction.get(orderRef);

      if (!orderSnap.exists()) {
        throw new Error("Order not found.");
      }

      const orderData = orderSnap.data();
      const trackingToken = orderData.trackingToken;

      // 2. Read the public status document BEFORE writing anything.
      let statusRef = null;
      let statusSnap = null;

      if (trackingToken) {
        statusRef = doc(db, "orderStatus", trackingToken);
        statusSnap = await transaction.get(statusRef);
      }

      // 3. All reads are now complete. Perform writes.
      transaction.update(orderRef, {
        status: newStatus,
        updatedAt: serverTimestamp(),
      });

      if (trackingToken && statusRef) {
        if (statusSnap.exists()) {
          transaction.update(statusRef, {
            status: newStatus,
            updatedAt: serverTimestamp(),
          });
        } else {
          transaction.set(statusRef, {
            trackingToken,
            orderId,
            tableNumber: orderData.tableNumber || "",
            status: newStatus,
            createdAt: orderData.createdAt || serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  };

  const handleStatusChange = async (orderId, newStatus) => {
    try {
      await updateOrderAndPublicStatus(orderId, newStatus);

      await logActivity("order_status_update", {
        orderId,
        status: newStatus,
      });
    } catch (error) {
      console.error("Failed to update order status:", error);
      alert(error.message || "Could not update order status.");
    }
  };

  const handleCancelOrder = async (orderId) => {
    if (!confirm("Cancel this order?")) return;

    try {
      await updateOrderAndPublicStatus(orderId, "Cancelled");

      await logActivity("order_cancel", { orderId });
    } catch (error) {
      console.error("Failed to cancel order:", error);
      alert(error.message || "Could not cancel order.");
    }
  };

  // --------------------------------------------------
  // DELETE ORDERS
  // --------------------------------------------------

  const deleteOrderAndPublicStatus = async (orderId) => {
    const orderRef = doc(db, "orders", orderId);
    const orderSnap = await getDoc(orderRef);

    if (!orderSnap.exists()) return;

    const orderData = orderSnap.data();
    const batch = writeBatch(db);

    if (orderData.trackingToken) {
      const statusRef = doc(
        db,
        "orderStatus",
        orderData.trackingToken
      );

      const statusSnap = await getDoc(statusRef);

      if (statusSnap.exists()) {
        batch.delete(statusRef);
      }
    }

    batch.delete(orderRef);
    await batch.commit();
  };

  const handleDeleteOrder = async (orderId) => {
    if (
      !confirm(
        "Delete this order permanently? This action cannot be undone."
      )
    ) {
      return;
    }

    try {
      await deleteOrderAndPublicStatus(orderId);
      await logActivity("order_delete", { orderId });
    } catch (error) {
      console.error("Failed to delete order:", error);
      alert(error.message || "Could not delete order.");
    }
  };

  const handleBulkDelete = async () => {
    const deletableOrders = Array.from(selectedOrders).filter((id) => {
      const order = orders.find((item) => item.id === id);
      return order && FINAL_STATUSES.includes(order.status);
    });

    if (deletableOrders.length === 0) {
      alert("No completed or cancelled orders selected.");
      return;
    }

    if (
      !confirm(
        `Delete ${deletableOrders.length} selected orders permanently?`
      )
    ) {
      return;
    }

    try {
      for (const orderId of deletableOrders) {
        await deleteOrderAndPublicStatus(orderId);
        await logActivity("order_bulk_delete", { orderId });
      }

      setSelectedOrders(new Set());
      alert(`Successfully deleted ${deletableOrders.length} orders.`);
    } catch (error) {
      console.error("Bulk delete failed:", error);
      alert(error.message || "Could not delete some orders.");
    }
  };

  const toggleOrderSelection = (orderId) => {
    setSelectedOrders((previous) => {
      const updated = new Set(previous);

      if (updated.has(orderId)) {
        updated.delete(orderId);
      } else {
        updated.add(orderId);
      }

      return updated;
    });
  };

  const selectAllDeletable = () => {
    const deletableIds = orders
      .filter((order) => FINAL_STATUSES.includes(order.status))
      .map((order) => order.id);

    setSelectedOrders(new Set(deletableIds));
  };

  // --------------------------------------------------
  // MENU CRUD
  // --------------------------------------------------

  const openAddModal = () => {
    setEditingItem(null);

    setMenuForm({
      name: "",
      description: "",
      price: "",
      category: "",
      image: "",
      available: true,
    });

    setIsMenuModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);

    setMenuForm({
      name: item.name || "",
      description: item.description || "",
      price: String(item.price ?? ""),
      category: item.category || "",
      image: item.image || "",
      available:
        typeof item.available === "boolean" ? item.available : true,
    });

    setIsMenuModalOpen(true);
  };

  const closeModal = () => setIsMenuModalOpen(false);

  const handleMenuSubmit = async (event) => {
    event.preventDefault();

    const price = Number(menuForm.price);

    if (
      !menuForm.name.trim() ||
      !Number.isFinite(price) ||
      price < 0
    ) {
      alert("Please provide a valid name and price.");
      return;
    }

    const payload = {
      name: menuForm.name.trim(),
      description: menuForm.description.trim(),
      price,
      category: menuForm.category.trim(),
      image: menuForm.image.trim(),
      available: Boolean(menuForm.available),
      updatedAt: serverTimestamp(),
    };

    try {
      if (editingItem) {
        await updateDoc(doc(db, "menu", editingItem.id), payload);

        await logActivity("menu_update", {
          id: editingItem.id,
          name: payload.name,
        });
      } else {
        const added = await addDoc(menuCol, {
          ...payload,
          createdAt: serverTimestamp(),
        });

        await logActivity("menu_add", {
          id: added.id,
          name: payload.name,
        });
      }

      closeModal();
    } catch (error) {
      console.error("Failed to save menu item:", error);
      alert(error.message || "Could not save item.");
    }
  };

  const handleDeleteItem = async (id) => {
    if (!confirm("Delete this item?")) return;

    try {
      await deleteDoc(doc(db, "menu", id));
      await logActivity("menu_delete", { id });
    } catch (error) {
      console.error("Failed to delete menu item:", error);
      alert("Could not delete item.");
    }
  };

  // --------------------------------------------------
  // SETTINGS
  // --------------------------------------------------

  const saveSettings = async (event) => {
    event.preventDefault();
    setSavingSettings(true);

    try {
      const restaurantName = settings.restaurantName.trim();

      if (!restaurantName) {
        alert("Restaurant name cannot be empty.");
        return;
      }

      const taxValue =
        settings.taxPercent === "" ? 0 : Number(settings.taxPercent);

      if (
        !Number.isFinite(taxValue) ||
        taxValue < 0 ||
        taxValue > 100
      ) {
        alert("Enter a valid tax percentage between 0 and 100.");
        return;
      }

      await setDoc(
        settingsDocRef,
        {
          taxPercent: taxValue,
          restaurantName,
          logoURL: settings.logoURL || "",
          contact: settings.contact || "",
          address: settings.address || "",
          phone: settings.phone || "",
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      await logActivity("settings_update", {});

      setIsEditingSettings(false);
      editingSettingsRef.current = false;

      alert("Settings saved successfully.");
    } catch (error) {
      console.error("Failed to save settings:", error);
      alert(error.message || "Could not save settings.");
    } finally {
      setSavingSettings(false);
    }
  };

  // --------------------------------------------------
  // STAFF MANAGEMENT
  // --------------------------------------------------

  const addStaff = async (event) => {
    event.preventDefault();

    const email = staffForm.email.trim();
    const password = staffForm.password;
    const role = staffForm.role || "staff";
    const name = staffForm.name.trim();

    if (!email || !password || !name) {
      alert("Email, password, and name are required.");
      return;
    }

    if (password.length < 6) {
      alert("Password must contain at least 6 characters.");
      return;
    }

    let secondaryApp = null;

    try {
      secondaryApp = initializeApp(
        app.options,
        `staffCreator-${Date.now()}`
      );

      const secondaryAuth = getAuth(secondaryApp);

      const credential = await createUserWithEmailAndPassword(
        secondaryAuth,
        email,
        password
      );

      const staffUid = credential.user.uid;

      await setDoc(doc(db, "staff", staffUid), {
        email,
        name,
        role,
        isAdmin: role === "admin",
        createdAt: serverTimestamp(),
      });

      await signOut(secondaryAuth);

      setStaffForm({
        email: "",
        password: "",
        role: "staff",
        name: "",
      });

      await logActivity("staff_add", {
        userId: staffUid,
        role,
        name,
      });

      alert("Staff account created successfully.");
    } catch (error) {
      console.error("Failed to add staff:", error);

      alert(
        error.code === "auth/email-already-in-use"
          ? "This email is already registered."
          : error.message || "Could not add staff."
      );
    } finally {
      if (secondaryApp) {
        try {
          await deleteApp(secondaryApp);
        } catch (error) {
          console.warn("Secondary app cleanup failed:", error);
        }
      }
    }
  };

  const deleteStaff = async (staffId, staffEmail) => {
    if (staffId === auth.currentUser?.uid) {
      alert("You cannot delete your own admin account here.");
      return;
    }

    if (
      !confirm(
        `Remove ${staffEmail} from the staff list?`
      )
    ) {
      return;
    }

    try {
      await deleteDoc(doc(db, "staff", staffId));

      await logActivity("staff_delete", {
        userId: staffId,
        email: staffEmail,
      });

      alert(
        "Staff profile removed. Their Firebase Authentication account still exists and must be deleted separately using a trusted backend or Firebase Console."
      );
    } catch (error) {
      console.error("Failed to delete staff:", error);
      alert(error.message || "Could not delete staff member.");
    }
  };

  // --------------------------------------------------
  // ORDER FILTERS
  // --------------------------------------------------

  const filteredOrders = useMemo(() => {
    const fromTs = filterFrom
      ? new Date(`${filterFrom}T00:00:00`).getTime()
      : null;

    const toTs = filterTo
      ? new Date(`${filterTo}T23:59:59.999`).getTime()
      : null;

    return orders.filter((order) => {
      if (
        filterTable &&
        !String(order.tableNumber || "")
          .toLowerCase()
          .includes(filterTable.toLowerCase())
      ) {
        return false;
      }

      if (
        filterStatus &&
        String(order.status || "").toLowerCase() !==
        filterStatus.toLowerCase()
      ) {
        return false;
      }

      const date = getOrderDate(order);
      const timestamp = date ? date.getTime() : 0;

      if (fromTs !== null && timestamp < fromTs) return false;
      if (toTs !== null && timestamp > toTs) return false;

      return true;
    });
  }, [orders, filterTable, filterStatus, filterFrom, filterTo]);

  // --------------------------------------------------
  // BILL CALCULATION
  // --------------------------------------------------

  const computeBill = (order) => {
    const items = Array.isArray(order.items) ? order.items : [];

    const calculatedSubtotal = items.reduce((sum, item) => {
      return (
        sum +
        Number(item?.price || 0) * Number(item?.quantity || 1)
      );
    }, 0);

    const subtotal = Number.isFinite(Number(order.subtotal))
      ? Number(order.subtotal)
      : calculatedSubtotal;

    const taxPercent =
      order.taxPercent !== undefined && order.taxPercent !== null
        ? Number(order.taxPercent)
        : Number(settings.taxPercent || 0);

    const tax = Number.isFinite(Number(order.tax))
      ? Number(order.tax)
      : subtotal * (taxPercent / 100);

    const total = Number.isFinite(Number(order.total))
      ? Number(order.total)
      : subtotal + tax;

    return { subtotal, tax, total, taxPercent };
  };

  // --------------------------------------------------
  // COMBINED SESSION BILL
  // --------------------------------------------------

  const getSessionKey = (order) => {
    if (!order.sessionId) return `legacy-${order.id}`;

    return `session-${order.tableNumber || "unknown"}-${order.sessionId}`;
  };

  const getSessionOrders = (order) => {
    const sessionKey = getSessionKey(order);

    return orders
      .filter((item) => getSessionKey(item) === sessionKey)
      .sort((a, b) => {
        const dateA = getOrderDate(a)?.getTime() || 0;
        const dateB = getOrderDate(b)?.getTime() || 0;

        return dateA - dateB;
      });
  };

  const isSessionBillRepresentative = (order) => {
    const sessionOrders = getSessionOrders(order);

    return (
      sessionOrders.length > 0 &&
      sessionOrders[0].id === order.id
    );
  };

  const getSessionBill = (order) => {
    const sessionOrders = getSessionOrders(order);

    if (sessionOrders.length === 0) return null;

    const allFinalized = sessionOrders.every((item) =>
      FINAL_STATUSES.includes(item.status)
    );

    if (!allFinalized) return null;

    const billableOrders = sessionOrders.filter(
      (item) => item.status === "Completed"
    );

    if (billableOrders.length === 0) return null;

    let subtotal = 0;
    let tax = 0;
    let total = 0;

    const combinedItems = [];

    billableOrders.forEach((item) => {
      const bill = computeBill(item);

      subtotal += bill.subtotal;
      tax += bill.tax;
      total += bill.total;

      if (Array.isArray(item.items)) {
        item.items.forEach((product) => {
          combinedItems.push({ ...product });
        });
      }
    });

    const firstOrder = billableOrders[0];

    return {
      ...firstOrder,
      id: sessionOrders[0].id,
      sessionId: order.sessionId || null,
      tableNumber:
        order.tableNumber || firstOrder.tableNumber || "",
      customerName: firstOrder.customerName || "",
      customerPhone:
        firstOrder.customerPhone || firstOrder.phone || "",
      customerEmail:
        firstOrder.customerEmail || firstOrder.email || "",
      items: combinedItems,
      subtotal,
      tax,
      total,
      taxPercent: firstOrder.taxPercent ?? settings.taxPercent,
      status: "Completed",
      timestamp:
        firstOrder.timestamp || firstOrder.createdAt || null,
      createdAt:
        firstOrder.createdAt || firstOrder.timestamp || null,
      orderCount: billableOrders.length,
      orderIds: billableOrders.map((item) => item.id),
    };
  };

  const generateBillPDF = async (order) => {
    try {
      const combinedBill = getSessionBill(order);

      if (!combinedBill) {
        alert(
          "The combined bill is not ready. Complete or cancel all orders in this session first."
        );
        return;
      }

      await generateOrderBillPDF({
        order: combinedBill,
        settings,
        title: "Combined Restaurant Bill",
      });

      await logActivity("combined_bill_generated", {
        tableNumber: combinedBill.tableNumber,
        sessionId: combinedBill.sessionId,
        orderIds: combinedBill.orderIds,
        orderCount: combinedBill.orderCount,
        total: combinedBill.total,
      });
    } catch (error) {
      console.error("Error generating combined PDF:", error);
      alert("Error generating PDF bill. Please try again.");
    }
  };

  // --------------------------------------------------
  // CSV EXPORT
  // --------------------------------------------------

  const exportSalesCSV = () => {
    const fromTs = reportRange.from
      ? new Date(`${reportRange.from}T00:00:00`).getTime()
      : null;

    const toTs = reportRange.to
      ? new Date(`${reportRange.to}T23:59:59.999`).getTime()
      : null;

    if (fromTs !== null && toTs !== null && fromTs > toTs) {
      alert("The start date cannot be after the end date.");
      return;
    }

    const reportOrders = orders.filter((order) => {
      const date = getOrderDate(order);
      const timestamp = date ? date.getTime() : 0;

      if (fromTs !== null && timestamp < fromTs) return false;
      if (toTs !== null && timestamp > toTs) return false;

      return true;
    });

    const rows = [
      [
        "OrderID",
        "Table",
        "Customer",
        "Subtotal",
        "Tax",
        "Total",
        "Status",
        "Timestamp",
      ],
    ];

    reportOrders.forEach((order) => {
      const { subtotal, tax, total } = computeBill(order);
      const date = getOrderDate(order);

      rows.push([
        order.id,
        order.tableNumber || "",
        order.customerName || "",
        subtotal.toFixed(2),
        tax.toFixed(2),
        total.toFixed(2),
        order.status || "",
        date ? date.toISOString() : "",
      ]);
    });

    const csv = rows
      .map((row) =>
        row
          .map((value) => `"${String(value).replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");

    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = `sales_${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;

    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    URL.revokeObjectURL(url);
  };

  // --------------------------------------------------
  // DASHBOARD DATA
  // --------------------------------------------------

  if (!authorized) {
    return (
      <div className="cafe-loading">
        <div className="cafe-loading-cup">☕</div>
        <p>Preparing your café dashboard...</p>
      </div>
    );
  }

  const today = new Date().toDateString();

  const todayOrders = orders.filter((order) => {
    const date = getOrderDate(order);
    return date && date.toDateString() === today;
  });

  const activeOrders = orders.filter(
    (order) => !FINAL_STATUSES.includes(order.status)
  );

  // Revenue counts completed orders only, not pending or cancelled ones.
  const todayRevenue = todayOrders
    .filter((order) => order.status === "Completed")
    .reduce((sum, order) => sum + computeBill(order).total, 0);

  const tabs = [
    { key: "orders", label: "Orders", icon: "☕" },
    { key: "menu", label: "Menu", icon: "🍰" },
    { key: "settings", label: "Settings", icon: "⚙️" },
    { key: "reports", label: "Reports", icon: "📊" },
    { key: "staff", label: "Staff", icon: "👥" },
  ];

  const inputClass =
    "cafe-input w-full rounded-xl px-4 py-3 outline-none transition";

  const buttonClass =
    "cafe-button rounded-xl px-4 py-2 font-semibold transition";

  return (
    <div className="cafe-dashboard min-h-screen">
      {/* TOP NAVIGATION */}
      <header className="cafe-topbar">
        <div className="cafe-brand">
          <div className="cafe-brand-icon">☕</div>
          <div>
            <h1>{settings.restaurantName || "Smart Café"}</h1>
            <p>ADMINISTRATION PANEL</p>
          </div>
        </div>

        <div className="cafe-topbar-right">
          <div className="cafe-live-indicator">
            <span />
            Live dashboard
          </div>
          <div className="cafe-admin-avatar">A</div>
        </div>
      </header>

      <main className="cafe-main">
        {/* WELCOME BANNER */}
        <section className="cafe-hero">
          <div className="cafe-hero-content">
            <span className="cafe-eyebrow">
              YOUR CAFÉ AT A GLANCE
            </span>
            <h2>Good business starts with a great brew.</h2>
            <p>
              Manage your orders, menu, team and daily performance from
              one place.
            </p>
            <div className="cafe-hero-date">
              ☀️{" "}
              {new Date().toLocaleDateString("en-IN", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </div>
          </div>
          <div className="cafe-hero-image" />
        </section>

        {/* NOTIFICATION */}
        <AnimatePresence>
          {notification && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="cafe-notification"
            >
              <span>🔔</span>
              {notification}
            </motion.div>
          )}
        </AnimatePresence>

        {/* SUMMARY CARDS */}
        <section className="cafe-stats-grid">
          <div className="cafe-stat-card">
            <div className="cafe-stat-icon">🧾</div>
            <div>
              <p>Total Orders</p>
              <h3>{orders.length}</h3>
              <span>All recorded orders</span>
            </div>
          </div>

          <div className="cafe-stat-card">
            <div className="cafe-stat-icon">🔥</div>
            <div>
              <p>Active Orders</p>
              <h3>{activeOrders.length}</h3>
              <span>Currently in progress</span>
            </div>
          </div>

          <div className="cafe-stat-card">
            <div className="cafe-stat-icon">💰</div>
            <div>
              <p>Today's Revenue</p>
              <h3>₹{todayRevenue.toFixed(2)}</h3>
              <span>Completed orders only</span>
            </div>
          </div>

          <div className="cafe-stat-card">
            <div className="cafe-stat-icon">🍽️</div>
            <div>
              <p>Menu Items</p>
              <h3>{menu.length}</h3>
              <span>Items in your menu</span>
            </div>
          </div>
        </section>

        {/* NAVIGATION */}
        <nav className="cafe-tabs">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`cafe-tab ${activeTab === tab.key ? "active" : ""
                }`}
            >
              <span>{tab.icon}</span>
              {tab.label}

              {tab.key === "orders" && activeOrders.length > 0 && (
                <span className="cafe-tab-count">
                  {activeOrders.length}
                </span>
              )}
            </button>
          ))}
        </nav>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            {/* ==========================================
                ORDERS TAB
            ========================================== */}
            {activeTab === "orders" && (
              <section className="cafe-panel">
                <div className="cafe-section-heading">
                  <div>
                    <span className="cafe-eyebrow">
                      ORDER MANAGEMENT
                    </span>
                    <h2>Recent Orders</h2>
                    <p>
                      Monitor and update customer orders in real time.
                    </p>
                  </div>

                  <span className="cafe-section-count">
                    {filteredOrders.length} orders
                  </span>
                </div>

                {/* TABLE SESSION MANAGEMENT */}
                <div className="cafe-session-management">
                  <div className="cafe-section-heading">
                    <div>
                      <span className="cafe-eyebrow">
                        TABLE MANAGEMENT
                      </span>
                      <h2>Table Sessions</h2>
                      <p>
                        Start a session before customers scan the QR
                        code. Mark payment and close it after billing.
                      </p>
                    </div>

                    <span className="cafe-section-count">
                      {activeTableSessions.length} active
                    </span>
                  </div>

                  {/* START SESSION BUTTONS */}
                  <div className="cafe-session-grid">
                    {TABLES.map((tableNumber) => {
                      const activeSession =
                        getActiveSessionForTable(tableNumber);

                      if (activeSession) return null;

                      return (
                        <div
                          key={tableNumber}
                          className="cafe-session-card"
                        >
                          <div className="cafe-session-card-top">
                            <div>
                              <span className="cafe-eyebrow">
                                TABLE
                              </span>
                              <h3>{tableNumber}</h3>
                            </div>

                            <span className="cafe-session-hint">
                              Closed
                            </span>
                          </div>

                          <p className="cafe-session-hint">
                            No active customer session. Start one to
                            allow ordering through this table's QR code.
                          </p>

                          <button
                            type="button"
                            disabled={startingTable === tableNumber}
                            onClick={() =>
                              handleStartTableSession(tableNumber)
                            }
                            className="cafe-primary-button"
                          >
                            {startingTable === tableNumber
                              ? "Starting..."
                              : "Start Table Session"}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* ACTIVE SESSION CARDS */}
                  <div className="cafe-session-grid">
                    {activeTableSessions.map((session) => {
                      const tableNumber =
                        session.tableNumber || session.id;

                      const sessionState =
                        getSessionOrderState(session);

                      const isClosing =
                        closingSessionId === session.sessionId;

                      const bill =
                        sessionState.orders.length > 0
                          ? getSessionBill(sessionState.orders[0])
                          : null;

                      return (
                        <div
                          key={session.id}
                          className="cafe-session-card"
                        >
                          <div className="cafe-session-card-top">
                            <div>
                              <span className="cafe-eyebrow">
                                TABLE
                              </span>
                              <h3>{tableNumber}</h3>
                            </div>

                            <span className="cafe-session-active">
                              Active
                            </span>
                          </div>

                          <div className="cafe-session-details">
                            <div>
                              <span>Orders in session</span>
                              <strong>
                                {sessionState.orderCount}
                              </strong>
                            </div>

                            <div>
                              <span>Session ID</span>
                              <strong
                                className="cafe-session-id"
                                title={session.sessionId}
                              >
                                {session.sessionId
                                  ? `${session.sessionId.slice(0, 10)}...`
                                  : "-"}
                              </strong>
                            </div>

                            <div>
                              <span>Started</span>
                              <strong>
                                {session.startedAt?.toDate
                                  ? session.startedAt
                                    .toDate()
                                    .toLocaleString()
                                  : "Unknown"}
                              </strong>
                            </div>
                          </div>

                          {sessionState.orderCount === 0 ? (
                            <p className="cafe-session-hint">
                              No orders have been placed in this session.
                            </p>
                          ) : sessionState.allFinalized ? (
                            <p className="cafe-session-ready">
                              All orders are completed or cancelled.
                            </p>
                          ) : (
                            <p className="cafe-session-hint">
                              {
                                sessionState.orders.filter(
                                  (order) =>
                                    !FINAL_STATUSES.includes(
                                      order.status
                                    )
                                ).length
                              }{" "}
                              unfinished order(s). Complete or cancel
                              them before billing.
                            </p>
                          )}

                          {bill && (
                            <div className="cafe-session-details">
                              <div>
                                <span>Combined bill</span>
                                <strong>
                                  ₹{Number(bill.total).toFixed(2)}
                                </strong>
                              </div>
                            </div>
                          )}

                          {session.paymentStatus === "paid" && (
                            <p className="cafe-session-ready">
                              Payment recorded for this session.
                            </p>
                          )}

                          <button
                            type="button"
                            disabled={
                              !sessionState.canClose || isClosing
                            }
                            onClick={() =>
                              handleCloseTableSession(session)
                            }
                            className="cafe-session-close-button"
                          >
                            {isClosing
                              ? "Processing..."
                              : bill
                                ? "Mark as Paid & Close Session"
                                : "Close Session (No Payment)"}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {activeTableSessions.length === 0 && (
                    <div className="cafe-empty cafe-session-empty">
                      <div>🍽️</div>
                      <strong>No active table sessions</strong>
                      <p>
                        Start a session for a table above before
                        customers place orders.
                      </p>
                    </div>
                  )}
                </div>

                {/* FILTERS */}
                <div className="cafe-filter-grid">
                  <input
                    value={filterTable}
                    onChange={(e) => setFilterTable(e.target.value)}
                    placeholder="Search table..."
                    className={inputClass}
                  />

                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">All Statuses</option>
                    {[
                      "Pending",
                      "Preparing",
                      "Served",
                      "Completed",
                      "Cancelled",
                    ].map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>

                  <input
                    type="date"
                    value={filterFrom}
                    onChange={(e) => setFilterFrom(e.target.value)}
                    className={inputClass}
                  />

                  <input
                    type="date"
                    value={filterTo}
                    onChange={(e) => setFilterTo(e.target.value)}
                    className={inputClass}
                  />
                </div>

                {selectedOrders.size > 0 && (
                  <div className="cafe-bulk-actions">
                    <span>
                      {selectedOrders.size} order(s) selected
                    </span>

                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={handleBulkDelete}
                        className="cafe-danger-button"
                      >
                        🗑 Delete Selected
                      </button>

                      <button
                        onClick={() => setSelectedOrders(new Set())}
                        className="cafe-secondary-button"
                      >
                        Clear Selection
                      </button>
                    </div>
                  </div>
                )}

                <div className="cafe-table-toolbar">
                  <button
                    onClick={selectAllDeletable}
                    className={buttonClass}
                  >
                    Select Completed / Cancelled
                  </button>
                </div>

                {/* ORDERS TABLE */}
                <div className="cafe-table-wrap">
                  <table className="cafe-table">
                    <thead>
                      <tr>
                        <th>
                          <input
                            type="checkbox"
                            checked={
                              selectedOrders.size > 0 &&
                              selectedOrders.size ===
                              filteredOrders.filter((order) =>
                                FINAL_STATUSES.includes(order.status)
                              ).length
                            }
                            onChange={(e) => {
                              if (e.target.checked) {
                                const ids = filteredOrders
                                  .filter((order) =>
                                    FINAL_STATUSES.includes(order.status)
                                  )
                                  .map((order) => order.id);

                                setSelectedOrders(new Set(ids));
                              } else {
                                setSelectedOrders(new Set());
                              }
                            }}
                          />
                        </th>
                        <th>Order ID</th>
                        <th>Table</th>
                        <th>Customer</th>
                        <th>Items</th>
                        <th>Subtotal</th>
                        <th>Tax</th>
                        <th>Total</th>
                        <th>Status</th>
                        <th>Time</th>
                        <th>Actions</th>
                      </tr>
                    </thead>

                    <tbody>
                      {filteredOrders.map((order) => {
                        const { subtotal, tax, total } =
                          computeBill(order);

                        const combinedBill = getSessionBill(order);

                        const showCombinedBill =
                          isSessionBillRepresentative(order) &&
                          combinedBill !== null;

                        return (
                          <tr key={order.id}>
                            <td>
                              {FINAL_STATUSES.includes(order.status) && (
                                <input
                                  type="checkbox"
                                  checked={selectedOrders.has(order.id)}
                                  onChange={() =>
                                    toggleOrderSelection(order.id)
                                  }
                                />
                              )}
                            </td>

                            <td>
                              <span className="cafe-order-id">
                                #{order.id.slice(0, 7)}
                              </span>
                            </td>

                            <td>
                              <span className="cafe-table-badge">
                                {order.tableNumber || "-"}
                              </span>
                            </td>

                            <td>{order.customerName || "-"}</td>

                            <td>
                              <div className="cafe-order-items">
                                {Array.isArray(order.items) &&
                                  order.items.length > 0
                                  ? order.items.map((item, index) => (
                                    <div key={index}>
                                      {typeof item === "string"
                                        ? item
                                        : item?.name || "Item"}
                                      {" ×"}
                                      {Number(item?.quantity || 1)}
                                    </div>
                                  ))
                                  : "-"}
                              </div>
                            </td>

                            <td>₹{subtotal.toFixed(2)}</td>
                            <td>₹{tax.toFixed(2)}</td>

                            <td className="cafe-price">
                              ₹{total.toFixed(2)}
                            </td>

                            <td>
                              <select
                                value={order.status || "Pending"}
                                onChange={(e) =>
                                  handleStatusChange(
                                    order.id,
                                    e.target.value
                                  )
                                }
                                className={`cafe-status-select status-${String(
                                  order.status || "pending"
                                ).toLowerCase()}`}
                              >
                                {[
                                  "Pending",
                                  "Preparing",
                                  "Served",
                                  "Completed",
                                  "Cancelled",
                                ].map((status) => (
                                  <option key={status} value={status}>
                                    {status}
                                  </option>
                                ))}
                              </select>
                            </td>

                            <td className="cafe-time">
                              {getOrderDate(order)
                                ? getOrderDate(order).toLocaleString()
                                : "-"}
                            </td>

                            <td>
                              <div className="flex flex-wrap gap-2">
                                {showCombinedBill && (
                                  <button
                                    onClick={() =>
                                      generateBillPDF(order)
                                    }
                                    className="cafe-small-button"
                                  >
                                    📄 Combined Bill
                                  </button>
                                )}

                                {FINAL_STATUSES.includes(order.status) ? (
                                  <button
                                    onClick={() =>
                                      handleDeleteOrder(order.id)
                                    }
                                    className="cafe-small-danger"
                                  >
                                    Delete
                                  </button>
                                ) : (
                                  <button
                                    onClick={() =>
                                      handleCancelOrder(order.id)
                                    }
                                    className="cafe-small-danger"
                                  >
                                    Cancel
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}

                      {filteredOrders.length === 0 && (
                        <tr>
                          <td colSpan={11} className="cafe-empty">
                            <div>☕</div>
                            <strong>No orders found</strong>
                            <p>
                              {orders.length === 0
                                ? "New customer orders will appear here."
                                : "Try changing your filters."}
                            </p>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* ==========================================
                MENU TAB
            ========================================== */}
            {activeTab === "menu" && (
              <section className="cafe-panel">
                <div className="cafe-section-heading">
                  <div>
                    <span className="cafe-eyebrow">
                      FOOD & BEVERAGES
                    </span>
                    <h2>Your Menu</h2>
                    <p>
                      Manage products, prices and availability.
                    </p>
                  </div>

                  <button
                    onClick={openAddModal}
                    className="cafe-primary-button"
                  >
                    + Add Menu Item
                  </button>
                </div>

                <div className="cafe-menu-grid">
                  {menu.map((item) => (
                    <motion.article
                      key={item.id}
                      layout
                      className="cafe-menu-card"
                    >
                      <div className="cafe-menu-image">
                        {item.image ? (
                          <img src={item.image} alt={item.name} />
                        ) : (
                          <div className="cafe-menu-placeholder">
                            ☕
                          </div>
                        )}

                        <span
                          className={`cafe-availability ${item.available
                            ? "available"
                            : "unavailable"
                            }`}
                        >
                          {item.available
                            ? "Available"
                            : "Unavailable"}
                        </span>
                      </div>

                      <div className="cafe-menu-info">
                        <span className="cafe-menu-category">
                          {item.category || "Menu item"}
                        </span>

                        <h3>{item.name}</h3>

                        <p>
                          {item.description ||
                            "No description added."}
                        </p>

                        <div className="cafe-menu-card-bottom">
                          <strong>
                            ₹{Number(item.price || 0).toFixed(2)}
                          </strong>

                          <div className="flex gap-2">
                            <button
                              onClick={() => openEditModal(item)}
                              className="cafe-small-button"
                            >
                              Edit
                            </button>

                            <button
                              onClick={() => handleDeleteItem(item.id)}
                              className="cafe-small-danger"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.article>
                  ))}

                  {menu.length === 0 && (
                    <div className="cafe-empty cafe-menu-empty">
                      <div>🍰</div>
                      <strong>Your menu is empty</strong>
                      <p>Add your first item to get started.</p>

                      <button
                        onClick={openAddModal}
                        className="cafe-primary-button"
                      >
                        Add Menu Item
                      </button>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* ==========================================
                SETTINGS TAB
            ========================================== */}
            {activeTab === "settings" && (
              <section className="cafe-panel">
                <div className="cafe-section-heading">
                  <div>
                    <span className="cafe-eyebrow">
                      PERSONALIZE YOUR CAFÉ
                    </span>
                    <h2>Restaurant Settings</h2>
                    <p>
                      Update the details customers see on your menu.
                    </p>
                  </div>

                  <div className="cafe-settings-icon">⚙️</div>
                </div>

                <form
                  onSubmit={saveSettings}
                  className="cafe-settings-form"
                  onChange={() => {
                    setIsEditingSettings(true);
                    editingSettingsRef.current = true;
                  }}
                >
                  <div>
                    <label>Restaurant Name</label>
                    <input
                      value={settings.restaurantName}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          restaurantName: e.target.value,
                        })
                      }
                      className={inputClass}
                      required
                    />
                  </div>

                  <div>
                    <label>Tax Percentage (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={settings.taxPercent}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          taxPercent:
                            e.target.value === ""
                              ? ""
                              : Number(e.target.value),
                        })
                      }
                      className={inputClass}
                      required
                    />
                  </div>

                  <div>
                    <label>Logo URL</label>
                    <input
                      value={settings.logoURL}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          logoURL: e.target.value,
                        })
                      }
                      className={inputClass}
                      placeholder="https://example.com/logo.png"
                    />
                  </div>

                  <div>
                    <label>Contact Email</label>
                    <input
                      type="email"
                      value={settings.contact}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          contact: e.target.value,
                        })
                      }
                      className={inputClass}
                      placeholder="contact@example.com"
                    />
                  </div>

                  <div>
                    <label>Restaurant Address</label>
                    <input
                      value={settings.address}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          address: e.target.value,
                        })
                      }
                      className={inputClass}
                      placeholder="Restaurant address"
                    />
                  </div>

                  <div>
                    <label>Phone Number</label>
                    <input
                      value={settings.phone}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          phone: e.target.value,
                        })
                      }
                      className={inputClass}
                      placeholder="Phone number"
                    />
                  </div>

                  <div className="cafe-settings-submit">
                    <button
                      disabled={savingSettings}
                      className="cafe-primary-button"
                    >
                      {savingSettings ? "Saving..." : "Save Settings"}
                    </button>
                  </div>
                </form>
              </section>
            )}

            {/* ==========================================
                REPORTS TAB
            ========================================== */}
            {activeTab === "reports" && (
              <section className="cafe-panel">
                <div className="cafe-section-heading">
                  <div>
                    <span className="cafe-eyebrow">
                      BUSINESS INSIGHTS
                    </span>
                    <h2>Reports & Billing</h2>
                    <p>
                      Export sales records and manage table QR codes.
                    </p>
                  </div>

                  <div className="cafe-settings-icon">📊</div>
                </div>

                <div className="cafe-report-grid">
                  <div className="cafe-report-card">
                    <div className="cafe-report-icon">📈</div>
                    <h3>Sales Reports</h3>
                    <p>
                      Select a date range and export your sales data as a
                      CSV spreadsheet.
                    </p>

                    <div className="space-y-3">
                      <div>
                        <label>From Date</label>
                        <input
                          type="date"
                          value={reportRange.from}
                          onChange={(e) =>
                            setReportRange({
                              ...reportRange,
                              from: e.target.value,
                            })
                          }
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label>To Date</label>
                        <input
                          type="date"
                          value={reportRange.to}
                          onChange={(e) =>
                            setReportRange({
                              ...reportRange,
                              to: e.target.value,
                            })
                          }
                          className={inputClass}
                        />
                      </div>

                      <button
                        onClick={exportSalesCSV}
                        className="cafe-primary-button w-full"
                      >
                        ↓ Export Sales CSV
                      </button>
                    </div>
                  </div>

                  <div className="cafe-report-card cafe-qr-card">
                    <div className="cafe-report-icon">▦</div>
                    <h3>Table QR Management</h3>
                    <p>
                      Generate and manage QR codes for your café tables.
                    </p>

                    <QRCodeGenerator />
                  </div>
                </div>

                <div className="cafe-pdf-note">
                  <span>📄</span>

                  <div>
                    <strong>Combined PDF Bills</strong>
                    <p>
                      Generate one combined bill after all orders in a
                      table session are completed or cancelled.
                      Cancelled orders are excluded from the bill.
                      After receiving payment, use Mark as Paid & Close
                      Session in Table Management.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* ==========================================
                STAFF TAB
            ========================================== */}
            {activeTab === "staff" && (
              <section className="cafe-panel">
                <div className="cafe-section-heading">
                  <div>
                    <span className="cafe-eyebrow">YOUR TEAM</span>
                    <h2>Staff Management</h2>
                    <p>
                      Create and manage your café staff accounts.
                    </p>
                  </div>

                  <div className="cafe-settings-icon">👥</div>
                </div>

                <form onSubmit={addStaff} className="cafe-staff-form">
                  <div>
                    <label>Full Name</label>
                    <input
                      value={staffForm.name}
                      onChange={(e) =>
                        setStaffForm({
                          ...staffForm,
                          name: e.target.value,
                        })
                      }
                      placeholder="Staff name"
                      className={inputClass}
                      required
                    />
                  </div>

                  <div>
                    <label>Email Address</label>
                    <input
                      type="email"
                      value={staffForm.email}
                      onChange={(e) =>
                        setStaffForm({
                          ...staffForm,
                          email: e.target.value,
                        })
                      }
                      placeholder="staff@example.com"
                      className={inputClass}
                      required
                    />
                  </div>

                  <div>
                    <label>Password</label>
                    <input
                      type="password"
                      value={staffForm.password}
                      onChange={(e) =>
                        setStaffForm({
                          ...staffForm,
                          password: e.target.value,
                        })
                      }
                      placeholder="Minimum 6 characters"
                      className={inputClass}
                      minLength={6}
                      required
                    />
                  </div>

                  <div>
                    <label>Role</label>
                    <select
                      value={staffForm.role}
                      onChange={(e) =>
                        setStaffForm({
                          ...staffForm,
                          role: e.target.value,
                        })
                      }
                      className={inputClass}
                    >
                      <option value="staff">Staff</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>

                  <div className="cafe-staff-submit">
                    <button className="cafe-primary-button w-full">
                      + Add Staff Member
                    </button>
                  </div>
                </form>

                <div className="cafe-team-heading">
                  <h3>Team Members</h3>
                  <span>{staff.length} registered</span>
                </div>

                <div className="cafe-table-wrap">
                  <table className="cafe-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Email</th>
                        <th>Role</th>
                        <th>Created</th>
                        <th>Actions</th>
                      </tr>
                    </thead>

                    <tbody>
                      {staff.map((member) => (
                        <tr key={member.id}>
                          <td>
                            <div className="cafe-member">
                              <div className="cafe-member-avatar">
                                {(member.name || "S")
                                  .charAt(0)
                                  .toUpperCase()}
                              </div>

                              {member.name || "-"}
                            </div>
                          </td>

                          <td>{member.email}</td>

                          <td>
                            <span
                              className={`cafe-role ${member.role === "admin"
                                ? "admin"
                                : "staff"
                                }`}
                            >
                              {member.role}
                            </span>
                          </td>

                          <td>
                            {member.createdAt?.toDate
                              ? member.createdAt
                                .toDate()
                                .toLocaleString()
                              : "-"}
                          </td>

                          <td>
                            {member.role !== "admin" ? (
                              <button
                                onClick={() =>
                                  deleteStaff(member.id, member.email)
                                }
                                className="cafe-small-danger"
                              >
                                Remove
                              </button>
                            ) : (
                              <span className="cafe-protected">
                                Protected
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}

                      {staff.length === 0 && (
                        <tr>
                          <td colSpan={5} className="cafe-empty">
                            No staff members found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </motion.div>
        </AnimatePresence>

        {/* FOOTER */}
        <footer className="cafe-footer">
          <span>☕ {settings.restaurantName || "Smart Café"}</span>
          <span>Made for better café management</span>
        </footer>
      </main>

      {/* MENU ADD / EDIT MODAL */}
      <AnimatePresence>
        {isMenuModalOpen && (
          <motion.div
            className="cafe-modal-overlay cafe-menu-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div
              className="cafe-modal-backdrop"
              onClick={closeModal}
            />

            <motion.div
              initial={{ opacity: 0, y: 25, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.98 }}
              transition={{ duration: 0.22 }}
              className="cafe-modal cafe-menu-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="menu-modal-title"
            >
              <div className="cafe-menu-modal-header">
                <div className="cafe-menu-modal-title">
                  <span className="cafe-menu-modal-icon">☕</span>

                  <div>
                    <span className="cafe-eyebrow">
                      CAFÉ MENU MANAGEMENT
                    </span>

                    <h2 id="menu-modal-title">
                      {editingItem
                        ? "Edit Menu Item"
                        : "Add Menu Item"}
                    </h2>

                    <p>
                      {editingItem
                        ? "Update the details of your menu item."
                        : "Add something delicious to your café menu."}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeModal}
                  className="cafe-menu-close"
                  aria-label="Close modal"
                >
                  ✕
                </button>
              </div>

              <form
                onSubmit={handleMenuSubmit}
                className="cafe-menu-form"
              >
                <div className="cafe-form-section">
                  <div className="cafe-form-section-heading">
                    <span className="cafe-form-section-number">
                      01
                    </span>

                    <div>
                      <h3>Basic Information</h3>
                      <p>
                        Enter the name and category of your item.
                      </p>
                    </div>
                  </div>

                  <div className="cafe-menu-form-grid">
                    <div className="cafe-field">
                      <label htmlFor="menu-item-name">
                        Item Name <span>*</span>
                      </label>

                      <input
                        id="menu-item-name"
                        type="text"
                        value={menuForm.name}
                        onChange={(e) =>
                          setMenuForm((previous) => ({
                            ...previous,
                            name: e.target.value,
                          }))
                        }
                        placeholder="e.g. Cappuccino"
                        required
                      />
                    </div>

                    <div className="cafe-field">
                      <label htmlFor="menu-item-category">
                        Category
                      </label>

                      <input
                        id="menu-item-category"
                        type="text"
                        value={menuForm.category}
                        onChange={(e) =>
                          setMenuForm((previous) => ({
                            ...previous,
                            category: e.target.value,
                          }))
                        }
                        placeholder="e.g. Coffee, Desserts"
                      />
                    </div>
                  </div>

                  <div className="cafe-field">
                    <label htmlFor="menu-item-description">
                      Description
                    </label>

                    <textarea
                      id="menu-item-description"
                      value={menuForm.description}
                      onChange={(e) =>
                        setMenuForm((previous) => ({
                          ...previous,
                          description: e.target.value,
                        }))
                      }
                      placeholder="Describe the ingredients, flavour and serving style..."
                      rows={3}
                    />

                    <span className="cafe-field-hint">
                      A short description helps customers choose.
                    </span>
                  </div>
                </div>

                <div className="cafe-form-section">
                  <div className="cafe-form-section-heading">
                    <span className="cafe-form-section-number">
                      02
                    </span>

                    <div>
                      <h3>Pricing</h3>
                      <p>Set the selling price for this item.</p>
                    </div>
                  </div>

                  <div className="cafe-field cafe-price-field">
                    <label htmlFor="menu-item-price">
                      Price (₹) <span>*</span>
                    </label>

                    <div className="cafe-price-input-wrap">
                      <span>₹</span>

                      <input
                        id="menu-item-price"
                        type="number"
                        min="0"
                        step="0.01"
                        value={menuForm.price}
                        onChange={(e) =>
                          setMenuForm((previous) => ({
                            ...previous,
                            price: e.target.value,
                          }))
                        }
                        placeholder="0.00"
                        required
                      />
                    </div>
                  </div>
                </div>

                <div className="cafe-form-section">
                  <div className="cafe-form-section-heading">
                    <span className="cafe-form-section-number">
                      03
                    </span>

                    <div>
                      <h3>Product Image</h3>
                      <p>
                        Add a photo to make your menu more attractive.
                      </p>
                    </div>
                  </div>

                  <div className="cafe-field">
                    <label htmlFor="menu-item-image">
                      Image URL
                    </label>

                    <input
                      id="menu-item-image"
                      type="url"
                      value={menuForm.image}
                      onChange={(e) =>
                        setMenuForm((previous) => ({
                          ...previous,
                          image: e.target.value,
                        }))
                      }
                      placeholder="https://example.com/your-food-image.jpg"
                    />
                  </div>

                  {menuForm.image && (
                    <div className="cafe-image-preview">
                      <img
                        src={menuForm.image}
                        alt="Menu item preview"
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                      />

                      <div className="cafe-image-preview-footer">
                        <span>Image Preview</span>

                        <button
                          type="button"
                          onClick={() =>
                            setMenuForm((previous) => ({
                              ...previous,
                              image: "",
                            }))
                          }
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="cafe-availability-card">
                  <div className="cafe-availability-text">
                    <span className="cafe-availability-icon">✓</span>

                    <div>
                      <strong>Available for customers</strong>

                      <p>
                        {menuForm.available
                          ? "Customers can see and order this item."
                          : "This item will be unavailable to customers."}
                      </p>
                    </div>
                  </div>

                  <label className="cafe-switch">
                    <input
                      type="checkbox"
                      checked={menuForm.available}
                      onChange={(e) =>
                        setMenuForm((previous) => ({
                          ...previous,
                          available: e.target.checked,
                        }))
                      }
                    />

                    <span className="cafe-switch-slider" />
                  </label>
                </div>

                <div className="cafe-menu-modal-footer">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="cafe-modal-cancel"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className="cafe-modal-submit"
                  >
                    {editingItem ? "Save Changes" : "Add Menu Item"}
                    <span>→</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}