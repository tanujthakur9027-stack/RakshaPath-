import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import splashRoadImg from '../assets/splash-road.jpg';

/**
 * Full-screen Splash Screen (IMAGE 2 Reference)
 * Displays for ~3 seconds with smooth fade-in and fade-out,
 * then automatically proceeds to Login / Sign Up.
 */
export default function SplashScreen({ onFinish }) {
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    const fadeTimer = setTimeout(() => {
      setFadingOut(true);
    }, 2500);

    const finishTimer = setTimeout(() => {
      onFinish?.();
    }, 3050);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(finishTimer);
    };
  }, [onFinish]);

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden select-none transition-opacity duration-500 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Full-screen scenic green road & cycling pathway */}
      <img
        src={splashRoadImg}
        alt="Scenic green cycling road under warm sunlight"
        className="absolute inset-0 w-full h-full object-cover scale-105"
      />

      {/* Cinematic warm dark gradient overlay so text remains crisp and readable */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(20, 26, 20, 0.48) 0%, rgba(18, 22, 18, 0.42) 45%, rgba(16, 18, 16, 0.78) 100%)',
        }}
      />

      {/* Centered Logo & Exact Title */}
      <div className="relative z-10 flex flex-col items-center text-center px-6 max-w-2xl animate-splash-in">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#F28C45] to-[#E87532] flex items-center justify-center shadow-2xl border border-white/25 mb-6">
          <ShieldCheck className="w-9 h-9 text-white" strokeWidth={2.3} />
        </div>

        <p className="text-xs sm:text-sm font-semibold tracking-[0.28em] uppercase text-[#FCE9DD] mb-3">
          RakshaPath • Emergency Mobility
        </p>

        <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white drop-shadow-lg leading-tight">
          SAFE ROUTE WITH RAKSHA PATH
        </h1>

        <div className="mt-8 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#F6B17A] animate-pulse" />
          <span className="text-xs text-white/80 font-medium tracking-wide">
            Preparing your safe navigation experience...
          </span>
        </div>
      </div>

      {/* Subtle bottom progress bar */}
      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 w-40 h-1 rounded-full bg-white/25 overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-[#F6B17A] to-[#F28C45] rounded-full transition-all duration-[2500ms] ease-out"
          style={{ width: fadingOut ? '100%' : '88%' }}
        />
      </div>
    </div>
  );
}
