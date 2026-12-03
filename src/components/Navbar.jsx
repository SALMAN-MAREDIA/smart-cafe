
import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Coffee, Menu, X, ShoppingBag, ArrowRight } from "lucide-react";

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const links = [
    { name: "Home", path: "/" },
    { name: "Menu", path: "/menu" },
    { name: "Contact", path: "/contact" },
  ];

  const isActive = (path) => location.pathname === path;

  return (
    <nav className="sticky top-0 z-50 bg-[#fffaf3] shadow-[0_3px_20px_rgba(53,37,30,0.08)] border-b border-[#eadfd3]">
      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="h-20 flex items-center justify-between">

          {/* Logo */}
          <Link to="/" className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-[#35251e] flex items-center justify-center shadow-md">
              <Coffee className="w-7 h-7 text-[#e3b58e]" />
            </div>

            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#35251e] tracking-tight">
                Café Management
              </h1>
              <p className="text-[10px] sm:text-xs text-[#a66a3f] font-semibold tracking-[2px] uppercase">
                Good Coffee. Great Moments.
              </p>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden md:flex items-center gap-9">
            {links.map((link) => (
              <Link
                key={link.path}
                to={link.path}
                className={`relative py-2 text-sm font-semibold transition-colors duration-200 ${isActive(link.path)
                    ? "text-[#a66a3f]"
                    : "text-[#5d4a3e] hover:text-[#a66a3f]"
                  }`}
              >
                {link.name}

                {isActive(link.path) && (
                  <span className="absolute left-0 right-0 -bottom-1 h-0.5 bg-[#a66a3f] rounded-full" />
                )}
              </Link>
            ))}
          </div>

          {/* Order Button */}
          <div className="hidden md:block">
            <button
              onClick={() => navigate("/menu")}
              className="flex items-center gap-2 bg-[#a66a3f] hover:bg-[#8b5735] text-white px-5 py-3 rounded-xl text-sm font-bold shadow-md transition-all duration-300 hover:-translate-y-0.5"
            >
              <ShoppingBag className="w-4 h-4" />
              Order Now
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {/* Mobile Menu Toggle */}
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="md:hidden w-11 h-11 rounded-xl bg-[#f0e5d9] text-[#35251e] flex items-center justify-center"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? (
              <X className="w-6 h-6" />
            ) : (
              <Menu className="w-6 h-6" />
            )}
          </button>
        </div>

        {/* Mobile Navigation */}
        {mobileOpen && (
          <div className="md:hidden border-t border-[#eadfd3] py-5">
            <div className="flex flex-col gap-2">
              {links.map((link) => (
                <Link
                  key={link.path}
                  to={link.path}
                  onClick={() => setMobileOpen(false)}
                  className={`px-4 py-3 rounded-xl font-semibold transition-colors ${isActive(link.path)
                      ? "bg-[#f0e5d9] text-[#a66a3f]"
                      : "text-[#5d4a3e] hover:bg-[#f7f0e8]"
                    }`}
                >
                  {link.name}
                </Link>
              ))}

              <button
                onClick={() => {
                  setMobileOpen(false);
                  navigate("/menu");
                }}
                className="mt-2 flex items-center justify-center gap-2 bg-[#35251e] text-white px-5 py-3 rounded-xl font-bold"
              >
                <ShoppingBag className="w-4 h-4" />
                Order Now
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
