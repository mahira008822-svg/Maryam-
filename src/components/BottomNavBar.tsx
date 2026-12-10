import { useEffect, useState } from 'react';
import { LayoutGrid, ShoppingCart, Store, User } from 'lucide-react';

export type BottomNavTab = 'home' | 'categories' | 'account' | 'cart' | 'none';

interface BottomNavBarProps {
  activeTab: BottomNavTab;
  cartCount: number;
  cartPulseKey?: number;
  onHome: () => void;
  onCategories: () => void;
  onAccount: () => void;
  onCart: () => void;
}

export function BottomNavBar({
  activeTab,
  cartCount,
  cartPulseKey = 0,
  onHome,
  onCategories,
  onAccount,
  onCart,
}: BottomNavBarProps) {
  const [pulsing, setPulsing] = useState(false);

  useEffect(() => {
    if (!cartPulseKey) return;
    setPulsing(false);
    const raf = window.requestAnimationFrame(() => {
      setPulsing(true);
    });
    const timer = window.setTimeout(() => {
      setPulsing(false);
    }, 450);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [cartPulseKey]);

  return (
    <nav
      aria-label="Bottom navigation"
      className="fixed bottom-0 inset-x-0 z-30 border-t border-[#E6DFD3] bg-white/95 backdrop-blur-sm"
    >
      <div className="mx-auto grid max-w-6xl grid-cols-4 items-center px-2 py-2">
        <button
          type="button"
          onClick={onHome}
          aria-label="Home"
          className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1 text-[11px] font-semibold transition-colors ${
            activeTab === 'home'
              ? 'text-[#C2410C]'
              : 'text-zinc-600 hover:text-zinc-900'
          }`}
        >
          <Store className="h-5 w-5" />
          <span>Home</span>
        </button>

        <button
          type="button"
          onClick={onCategories}
          aria-label="Categories"
          className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1 text-[11px] font-semibold transition-colors ${
            activeTab === 'categories'
              ? 'text-[#C2410C]'
              : 'text-zinc-600 hover:text-zinc-900'
          }`}
        >
          <LayoutGrid className="h-5 w-5" />
          <span>Categories</span>
        </button>

        <button
          type="button"
          onClick={onAccount}
          aria-label="Account and App Settings"
          className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1 text-[11px] font-semibold transition-colors ${
            activeTab === 'account'
              ? 'text-[#C2410C]'
              : 'text-zinc-600 hover:text-zinc-900'
          }`}
        >
          <User className="h-5 w-5" />
          <span>Account</span>
        </button>

        <button
          type="button"
          onClick={onCart}
          aria-label={`Cart (${cartCount} items)`}
          className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-1 text-[11px] font-semibold transition-colors ${
            activeTab === 'cart'
              ? 'text-[#C2410C]'
              : 'text-zinc-600 hover:text-zinc-900'
          }`}
        >
          <span
            data-cart-target="true"
            className={`relative inline-flex ${pulsing ? 'animate-cart-land' : ''}`}
          >
            <ShoppingCart
              className={`h-5 w-5 transition-colors ${
                pulsing ? 'text-[#C2410C]' : ''
              }`}
            />
            {cartCount > 0 && (
              <span
                className={`absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#C2410C] px-1 font-mono text-[10px] font-bold text-white ${
                  pulsing ? 'animate-cart-badge-pop' : ''
                }`}
              >
                {cartCount}
              </span>
            )}
          </span>
          <span>Cart</span>
        </button>
      </div>
    </nav>
  );
}

