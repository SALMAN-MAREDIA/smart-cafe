
import React from "react";
import { motion } from "framer-motion";
import { ArrowRight, ShoppingBag } from "lucide-react";
import { useNavigate } from "react-router-dom";

export default function MenuPreview() {
  const navigate = useNavigate();

  const items = [
    {
      id: 1,
      name: "Margherita Pizza",
      category: "Freshly Baked",
      price: "₹299",
      img: "https://images.unsplash.com/photo-1579751626657-72bc17010498?auto=format&fit=crop&w=800&q=85",
    },
    {
      id: 2,
      name: "Classic Cheese Burger",
      category: "Customer Favourite",
      price: "₹199",
      img: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=800&q=85",
    },
    {
      id: 3,
      name: "Creamy Alfredo Pasta",
      category: "Chef's Special",
      price: "₹249",
      img: "https://images.unsplash.com/photo-1645112411341-6c4fd023714a?auto=format&fit=crop&w=800&q=85",
    },
  ];

  return (
    <section className="bg-[#f7f3ed] py-20 px-5 sm:px-8">

      {/* Section Heading */}
      <div className="text-center max-w-2xl mx-auto mb-12">
        <span className="inline-block text-sm font-bold tracking-[3px] uppercase text-[#a66a3f] mb-3">
          From Our Kitchen
        </span>

        <h2 className="text-3xl sm:text-4xl md:text-5xl font-bold text-[#35251e]">
          Popular Dishes
        </h2>

        <p className="text-[#806d60] mt-4 text-base sm:text-lg">
          Fresh ingredients, delicious flavours, and food made
          with love. Discover what everyone is enjoying.
        </p>
      </div>

      {/* Food Cards */}
      <div className="grid gap-7 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 max-w-6xl mx-auto">
        {items.map((item, index) => (
          <motion.div
            key={item.id}
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: index * 0.15 }}
            className="group bg-white rounded-2xl overflow-hidden shadow-[0_8px_30px_rgba(53,37,30,0.07)] hover:shadow-[0_15px_40px_rgba(53,37,30,0.15)] transition-all duration-300 hover:-translate-y-2"
          >
            {/* Image */}
            <div className="relative h-56 overflow-hidden">
              <img
                src={item.img}
                alt={item.name}
                loading="lazy"
                className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
              />

              <span className="absolute top-4 left-4 bg-[#fffaf3] text-[#805438] text-xs font-bold px-3 py-2 rounded-full shadow">
                {item.category}
              </span>
            </div>

            {/* Details */}
            <div className="p-6">
              <h3 className="text-xl font-bold text-[#35251e]">
                {item.name}
              </h3>

              <div className="flex items-center justify-between mt-5">
                <p className="text-2xl font-extrabold text-[#a66a3f]">
                  {item.price}
                </p>

                <button
                  onClick={() => navigate("/menu")}
                  aria-label={`Order ${item.name}`}
                  className="w-11 h-11 rounded-xl bg-[#35251e] text-white flex items-center justify-center hover:bg-[#a66a3f] transition-colors duration-300"
                >
                  <ShoppingBag className="w-5 h-5" />
                </button>
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      {/* View Menu Button */}
      <div className="text-center mt-12">
        <button
          onClick={() => navigate("/menu")}
          className="inline-flex items-center gap-3 bg-[#a66a3f] hover:bg-[#8b5735] text-white px-8 py-4 rounded-xl font-bold shadow-lg transition-all duration-300 hover:-translate-y-1"
        >
          Explore Full Menu
          <ArrowRight className="w-5 h-5" />
        </button>
      </div>

    </section>
  );
}
