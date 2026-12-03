
import React from "react";
import { motion } from "framer-motion";
import { Coffee, ArrowRight, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";

export default function Hero() {
  const navigate = useNavigate();

  return (
    <section className="relative min-h-[560px] md:min-h-[650px] flex items-center overflow-hidden bg-[#35251e]">

      {/* Background Image */}
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{
          backgroundImage:
            "url('https://images.unsplash.com/photo-1442512595331-e89e73853f31?auto=format&fit=crop&w=2000&q=85')"
        }}
      />

      {/* Dark Overlay */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#24150f]/95 via-[#35251e]/80 to-[#35251e]/30" />

      {/* Decorative Elements */}
      <div className="absolute top-20 right-12 w-48 h-48 border border-white/10 rounded-full hidden md:block" />
      <div className="absolute top-28 right-20 w-32 h-32 border border-white/10 rounded-full hidden md:block" />

      {/* Content */}
      <div className="relative z-10 max-w-7xl mx-auto w-full px-6 sm:px-10 lg:px-12 py-20">

        <motion.div
          initial={{ opacity: 0, y: 25 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7 }}
          className="max-w-2xl"
        >
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#a66a3f]/30 border border-[#d49b6c]/40 text-[#f0c49e] text-sm font-semibold mb-7">
            <Sparkles className="w-4 h-4" />
            <span>Your daily coffee destination</span>
          </div>

          <h1 className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-bold text-white leading-[1.12] tracking-tight">
            Good Coffee.
            <br />
            <span className="text-[#d9a477]">Great Moments.</span>
          </h1>

          <p className="text-base sm:text-lg text-[#e2d2c4] mt-6 max-w-xl leading-relaxed">
            Discover delicious food, freshly brewed coffee, and
            unforgettable flavors. Your favorite café experience
            is just a few clicks away.
          </p>

          <div className="flex flex-col sm:flex-row gap-4 mt-9">

            <button
              onClick={() => navigate("/menu")}
              className="inline-flex items-center justify-center gap-3 px-7 py-4 bg-[#a66a3f] hover:bg-[#8b5735] text-white rounded-xl font-bold shadow-xl transition-all duration-300 hover:-translate-y-1"
            >
              <Coffee className="w-5 h-5" />
              Explore Menu
              <ArrowRight className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 px-5 py-3 text-[#e7d6c7]">
              <div className="w-10 h-10 rounded-full border border-white/30 flex items-center justify-center">
                <Coffee className="w-5 h-5 text-[#d9a477]" />
              </div>
              <span className="text-sm font-medium">
                Freshly prepared with care
              </span>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Bottom Decoration */}
      <div className="absolute bottom-0 left-0 right-0 h-2 bg-gradient-to-r from-[#805438] via-[#d9a477] to-[#805438]" />

    </section>
  );
}
