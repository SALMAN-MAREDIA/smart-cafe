
import React from "react";
import { Coffee, Heart, MapPin } from "lucide-react";

export default function Footer() {
  return (
    <footer className="bg-[#35251e] text-[#e8d8c8]">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-8">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-5">

          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#a66a3f] flex items-center justify-center">
              <Coffee className="w-6 h-6 text-white" />
            </div>

            <div>
              <h3 className="text-lg font-bold text-white">
                Café Management
              </h3>
              <p className="text-xs text-[#c8ad97]">
                Good Coffee. Great Moments.
              </p>
            </div>
          </div>

          {/* Location */}
          <div className="flex items-center gap-2 text-sm text-[#d3c0ad]">
            <MapPin className="w-4 h-4 text-[#c58b5c]" />
            <span>Made for coffee lovers</span>
          </div>
        </div>

        <div className="border-t border-white/10 mt-7 pt-5 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-[#bda895] text-center">
            © {new Date().getFullYear()} Café Management. All Rights Reserved.
          </p>

          <p className="flex items-center gap-1.5 text-xs text-[#bda895]">
            Crafted with <Heart className="w-3.5 h-3.5 text-[#d58a72] fill-[#d58a72]" /> for coffee lovers
          </p>
        </div>
      </div>
    </footer>
  );
}
