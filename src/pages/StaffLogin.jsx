
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Users,
  ArrowLeft,
  Eye,
  EyeOff,
  Coffee,
  Mail,
  Lock,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

import { auth, db } from "../firebaseConfig";
import {
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
} from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";

export default function StaffLogin() {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleLogin = async (e) => {
    e.preventDefault();

    setError("");
    setSuccess("");
    setLoading(true);

    let authenticated = false;

    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );

      authenticated = true;

      // Verify staff profile in Firestore.
      const staffRef = doc(db, "staff", credential.user.uid);
      const snap = await getDoc(staffRef);

      if (!snap.exists()) {
        throw new Error("Staff profile not found. Contact your administrator.");
      }

      const data = snap.data() || {};
      const role = String(data.role || "").trim().toLowerCase();

      if (role !== "staff" && role !== "admin") {
        throw new Error("Access denied. Your account does not have staff permissions.");
      }

      navigate("/staff-dashboard");
    } catch (err) {
      console.error("Staff login error:", err);

      if (authenticated) {
        try {
          await signOut(auth);
        } catch (signOutError) {
          console.error("Sign-out error:", signOutError);
        }
      }

      if (
        ["auth/invalid-credential", "auth/user-not-found",
          "auth/wrong-password"].includes(err.code)
      ) {
        setError("Incorrect email or password.");
      } else if (err.code === "permission-denied") {
        setError("Permission denied. Check your Firestore security rules.");
      } else {
        setError(err.message || "Login failed. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setError("");
    setSuccess("");

    if (!email.trim()) {
      setError("Enter your registered email address first.");
      return;
    }

    setResetLoading(true);

    try {
      await sendPasswordResetEmail(auth, email.trim());
      setSuccess("Password reset instructions have been sent to your email.");
    } catch (err) {
      console.error("Password reset error:", err);
      setError(err.message || "Unable to send password reset email.");
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5eee5] flex items-center justify-center p-4 sm:p-8">

      <motion.div
        initial={{ opacity: 0, y: 25 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55 }}
        className="w-full max-w-6xl min-h-[650px] bg-white rounded-[28px] overflow-hidden shadow-2xl grid lg:grid-cols-2"
      >

        {/* LEFT: COFFEE SHOP IMAGE */}
        <div className="relative hidden lg:block min-h-full">

          <img
            src="https://images.unsplash.com/photo-1445116572660-236099ec97a0?auto=format&fit=crop&w=1200&q=85"
            alt="Warm modern coffee shop interior"
            className="absolute inset-0 w-full h-full object-cover"
          />

          <div className="absolute inset-0 bg-gradient-to-t from-[#21140f]/95 via-[#21140f]/30 to-black/10" />

          <div className="absolute top-9 left-9 flex items-center gap-3 text-white">
            <div className="w-12 h-12 rounded-2xl bg-[#c58b5b] flex items-center justify-center">
              <Coffee size={26} />
            </div>

            <div>
              <h2 className="text-xl font-bold tracking-wide">
                Café Management
              </h2>
              <p className="text-xs text-white/70">
                Restaurant ordering system
              </p>
            </div>
          </div>

          <div className="absolute bottom-12 left-10 right-10 text-white">

            <span className="text-[#e8b887] uppercase tracking-[4px] text-xs font-semibold">
              Staff workspace
            </span>

            <h1 className="text-5xl font-bold leading-tight mt-4 mb-5">
              Great service.
              <br />
              Happy customers.
            </h1>

            <p className="text-white/75 text-base leading-7 max-w-md">
              Stay connected with your café operations, manage customer orders
              and help deliver a smooth dining experience.
            </p>

            <div className="flex gap-2 mt-8">
              <span className="w-10 h-1 rounded-full bg-[#d69a65]" />
              <span className="w-4 h-1 rounded-full bg-white/40" />
              <span className="w-4 h-1 rounded-full bg-white/40" />
            </div>
          </div>
        </div>

        {/* RIGHT: LOGIN FORM */}
        <div className="flex flex-col justify-center px-6 py-9 sm:px-12 lg:px-16">

          <button
            type="button"
            onClick={() => navigate("/")}
            className="flex items-center gap-2 text-sm text-[#8b7568] hover:text-[#a66c3f] transition w-fit mb-12"
          >
            <ArrowLeft size={17} />
            Back to home
          </button>

          <div className="mb-9">

            <div className="w-14 h-14 rounded-2xl bg-[#f4e8dc] text-[#9b633c] flex items-center justify-center mb-6">
              <Users size={30} />
            </div>

            <p className="text-xs uppercase tracking-[3px] text-[#ad805d] font-bold mb-3">
              Staff access
            </p>

            <h2 className="text-3xl sm:text-4xl font-bold text-[#34251e]">
              Welcome back
            </h2>

            <p className="text-[#96867d] mt-3 text-sm leading-6">
              Sign in to access your staff workspace and manage café operations.
            </p>
          </div>

          {/* ERROR MESSAGE */}
          {error && (
            <div className="mb-5 p-3 rounded-xl bg-red-50 border border-red-100 text-red-700 flex gap-2 text-sm">
              <AlertCircle size={18} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* SUCCESS MESSAGE */}
          {success && (
            <div className="mb-5 p-3 rounded-xl bg-green-50 border border-green-100 text-green-700 flex gap-2 text-sm">
              <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
              <span>{success}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-5">

            {/* EMAIL */}
            <div>
              <label className="block text-sm font-semibold text-[#59463b] mb-2">
                Email address
              </label>

              <div className="relative">
                <Mail
                  size={18}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-[#a28c7e]"
                />

                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="staff@example.com"
                  autoComplete="username"
                  required
                  className="w-full h-14 pl-12 pr-4 rounded-xl border border-[#e9ded4] bg-[#fcfaf8] text-[#34251e] outline-none focus:border-[#b77b4e] focus:ring-4 focus:ring-[#b77b4e]/10 transition"
                />
              </div>
            </div>

            {/* PASSWORD */}
            <div>
              <label className="block text-sm font-semibold text-[#59463b] mb-2">
                Password
              </label>

              <div className="relative">
                <Lock
                  size={18}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-[#a28c7e]"
                />

                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                  className="w-full h-14 pl-12 pr-12 rounded-xl border border-[#e9ded4] bg-[#fcfaf8] text-[#34251e] outline-none focus:border-[#b77b4e] focus:ring-4 focus:ring-[#b77b4e]/10 transition"
                />

                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[#9b887c] hover:text-[#8b5938]"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>

            {/* FORGOT PASSWORD */}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleForgotPassword}
                disabled={resetLoading}
                className="text-sm font-semibold text-[#a66c3f] hover:text-[#70462d] transition disabled:opacity-50"
              >
                {resetLoading ? "Sending..." : "Forgot password?"}
              </button>
            </div>

            {/* LOGIN BUTTON */}
            <motion.button
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              type="submit"
              disabled={loading}
              className="w-full h-14 rounded-xl bg-[#795039] hover:bg-[#5d3928] text-white font-bold shadow-lg shadow-[#795039]/20 transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 size={20} className="animate-spin" />
                  Signing in...
                </>
              ) : (
                <>
                  <Users size={19} />
                  Sign in to staff dashboard
                </>
              )}
            </motion.button>

          </form>

          {/* FOOTER */}
          <div className="mt-12 pt-6 border-t border-[#eee5de] text-center">

            <div className="flex items-center justify-center gap-2 text-[#987963]">
              <Coffee size={16} />
              <span className="text-xs font-semibold tracking-wider">
                BREWING BETTER EXPERIENCES
              </span>
            </div>

            <p className="text-xs text-[#aa9b91] mt-3">
              Secure staff access
            </p>
          </div>

        </div>
      </motion.div>
    </div>
  );
}
