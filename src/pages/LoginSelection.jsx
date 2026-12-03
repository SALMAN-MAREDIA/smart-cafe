
import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  Users,
  Coffee,
  MapPin,
  Phone,
  Mail,
  ArrowRight,
  LockKeyhole,
} from "lucide-react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebaseConfig";

export default function LoginSelection() {
  const navigate = useNavigate();

  const [settings, setSettings] = useState({
    restaurantName: "Smart Café",
    logoURL: "",
    address: "",
    phone: "",
    contact: "",
  });

  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const settingsDoc = await getDoc(doc(db, "settings", "app"));

        if (settingsDoc.exists()) {
          const data = settingsDoc.data();

          setSettings({
            restaurantName: data.restaurantName || "Smart Café",
            logoURL: data.logoURL || "",
            address: data.address || "",
            phone: data.phone || "",
            contact: data.contact || "",
          });
        }
      } catch (error) {
        console.error("Error fetching settings:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchSettings();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f7f3ed] p-6">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-[#e5d6c5] border-t-[#a66a3f] rounded-full animate-spin mx-auto mb-4" />
          <p className="text-[#765b48] font-medium">Preparing your café...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative flex items-center justify-center overflow-hidden bg-[#f7f3ed] px-4 py-10 sm:px-6">

      {/* Background decoration */}
      <div className="absolute -top-32 -right-24 w-96 h-96 rounded-full bg-[#e8d3bd]/40 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -left-24 w-96 h-96 rounded-full bg-[#c9a486]/20 blur-3xl pointer-events-none" />

      <div className="relative w-full max-w-5xl">

        {/* Main card */}
        <div className="grid grid-cols-1 md:grid-cols-2 overflow-hidden rounded-[28px] bg-[#fffaf3] border border-[#e7d9c9] shadow-[0_25px_80px_rgba(65,43,29,0.13)]">

          {/* Left branding panel */}
          <div className="relative flex flex-col justify-between min-h-[360px] md:min-h-[620px] overflow-hidden bg-[#38251d] p-8 sm:p-10 text-[#fffaf3]">

            {/* Decorative circles */}
            <div className="absolute -top-20 -right-20 w-64 h-64 border border-white/10 rounded-full" />
            <div className="absolute -top-12 -right-12 w-48 h-48 border border-white/10 rounded-full" />
            <div className="absolute -bottom-24 -left-20 w-72 h-72 bg-[#a66a3f]/15 rounded-full blur-2xl" />

            <div className="relative z-10">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#c99b70]/40 bg-white/5 px-4 py-2 text-xs font-semibold tracking-widest uppercase text-[#e8c7a6]">
                <Coffee size={15} />
                Café Management
              </div>

              <div className="mt-12 mb-8 flex justify-center">
                {settings.logoURL ? (
                  <img
                    src={settings.logoURL}
                    alt={settings.restaurantName}
                    className="max-h-44 max-w-[230px] object-contain drop-shadow-xl"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                ) : (
                  <div className="w-24 h-24 rounded-3xl bg-[#a66a3f]/20 border border-[#c99b70]/30 flex items-center justify-center">
                    <Coffee size={48} className="text-[#e8c7a6]" />
                  </div>
                )}
              </div>

              <p className="text-center text-[#c99b70] text-xs font-bold tracking-[0.3em] uppercase mb-4">
                Welcome to
              </p>

              <h1 className="text-center text-3xl sm:text-4xl font-bold leading-tight tracking-wide">
                {settings.restaurantName}
              </h1>

              <div className="w-16 h-1 bg-[#c58a58] rounded-full mx-auto mt-6 mb-6" />

              <p className="text-center text-[#e4d5c8] text-sm sm:text-base leading-7 max-w-sm mx-auto">
                Great coffee, warm hospitality, and seamless service.
                Sign in to access your café workspace.
              </p>
            </div>

            <div className="relative z-10 mt-10 pt-6 border-t border-white/10">
              <div className="space-y-3">
                {settings.address && (
                  <div className="flex items-start gap-3 text-sm text-[#e0cfc1]">
                    <MapPin size={17} className="text-[#c99b70] shrink-0 mt-0.5" />
                    <span>{settings.address}</span>
                  </div>
                )}

                {settings.phone && (
                  <div className="flex items-center gap-3 text-sm text-[#e0cfc1]">
                    <Phone size={17} className="text-[#c99b70] shrink-0" />
                    <span>{settings.phone}</span>
                  </div>
                )}

                {settings.contact && (
                  <div className="flex items-center gap-3 text-sm text-[#e0cfc1]">
                    <Mail size={17} className="text-[#c99b70] shrink-0" />
                    <span className="break-all">{settings.contact}</span>
                  </div>
                )}
              </div>

              <p className="text-xs text-[#a9917f] mt-7">
                © {new Date().getFullYear()} {settings.restaurantName}. All rights reserved.
              </p>
            </div>
          </div>

          {/* Right login panel */}
          <div className="flex flex-col justify-center p-7 sm:p-10 lg:p-12">

            <div className="mb-9">
              <div className="w-12 h-12 rounded-2xl bg-[#f1e4d5] flex items-center justify-center mb-5">
                <LockKeyhole size={24} className="text-[#805238]" />
              </div>

              <p className="text-xs font-bold tracking-[0.2em] uppercase text-[#a66a3f] mb-2">
                Secure Access
              </p>

              <h2 className="text-3xl font-bold text-[#35251e]">
                Sign in
              </h2>

              <p className="text-[#8b7563] text-sm mt-3 leading-6">
                Choose your account type to continue to your dashboard.
              </p>
            </div>

            <div className="space-y-5">

              {/* Admin Login */}
              <button
                onClick={() => navigate("/AdminLogin")}
                className="group w-full text-left rounded-2xl border border-[#e5d5c4] bg-white p-5 hover:border-[#a66a3f] hover:bg-[#fcf6ef] hover:shadow-[0_10px_25px_rgba(65,43,29,0.08)] transition-all duration-300"
              >
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 shrink-0 rounded-xl bg-[#493025] flex items-center justify-center group-hover:bg-[#654432] transition">
                    <ShieldCheck size={27} className="text-[#f4dfc7]" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <h3 className="text-lg font-bold text-[#35251e]">
                      Admin Login
                    </h3>
                    <p className="text-sm text-[#927b68] mt-1">
                      Manage your café and operations
                    </p>
                  </div>

                  <ArrowRight
                    size={21}
                    className="text-[#a66a3f] group-hover:translate-x-1 transition-transform shrink-0"
                  />
                </div>

                <div className="mt-4 pt-4 border-t border-[#eee4d9]">
                  <p className="text-xs text-[#9a8675]">
                    Dashboard · Menu · Orders · Staff · Reports
                  </p>
                </div>
              </button>

              {/* Staff Login */}
              <button
                onClick={() => navigate("/StaffLogin")}
                className="group w-full text-left rounded-2xl border border-[#e5d5c4] bg-white p-5 hover:border-[#b88b62] hover:bg-[#fcf6ef] hover:shadow-[0_10px_25px_rgba(65,43,29,0.08)] transition-all duration-300"
              >
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 shrink-0 rounded-xl bg-[#e9d8c5] flex items-center justify-center group-hover:bg-[#dfc4a8] transition">
                    <Users size={27} className="text-[#70472e]" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <h3 className="text-lg font-bold text-[#35251e]">
                      Staff Login
                    </h3>
                    <p className="text-sm text-[#927b68] mt-1">
                      Access your staff workspace
                    </p>
                  </div>

                  <ArrowRight
                    size={21}
                    className="text-[#a66a3f] group-hover:translate-x-1 transition-transform shrink-0"
                  />
                </div>

                <div className="mt-4 pt-4 border-t border-[#eee4d9]">
                  <p className="text-xs text-[#9a8675]">
                    Orders · Customer Service · Daily Operations
                  </p>
                </div>
              </button>

            </div>

            <div className="mt-9 flex items-center justify-center gap-2 text-xs text-[#a18b79]">
              <ShieldCheck size={15} />
              Secure authentication powered by Firebase
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}
