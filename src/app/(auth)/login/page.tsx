'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { Lock, Phone, ArrowRight, Eye, EyeOff, AlertCircle, KeyRound, User, Check } from 'lucide-react';
import { ACCOUNTS, authService } from '@/services/auth.service';

const LOGIN_ACCOUNTS = [ACCOUNTS.ray] as const;

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;

    const checkExistingSession = async () => {
      if (!authService.isAuthenticated()) {
        if (active) setCheckingSession(false);
        return;
      }

      const valid = await authService.verifySession();
      if (!active) return;

      if (valid) {
        router.replace('/dashboard');
      } else {
        setCheckingSession(false);
      }
    };

    checkExistingSession();
    return () => {
      active = false;
    };
  }, [router]);

  const handleSelectAccount = (account: (typeof LOGIN_ACCOUNTS)[number]) => {
    setIdentifier(account.phoneNumber);
    setPassword(account.defaultPassword);
    setSelectedAccountId(account.id);
    setErrorMessage(null);
  };

  const handleFormLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!identifier.trim()) {
      setErrorMessage('Please enter your phone number or email.');
      return;
    }

    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    setIsLoading(true);

    try {
      const res = await authService.loginWithCredentials(identifier, password);
      if (!res.success) {
        const msg = typeof res.error === 'string' ? res.error : res.error?.message || res.message || 'Invalid credentials. Access denied.';
        setErrorMessage(msg);
        setIsLoading(false);
        return;
      }

      router.replace('/dashboard');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Authentication error. Please try again.');
      setIsLoading(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#050505] p-4 text-[#E5E5E5] select-none">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#151515] border border-white/10 shadow-lg">
            <Lock className="h-5 w-5 text-white animate-pulse" />
          </div>
          <p className="font-mono text-xs text-[#777777] uppercase tracking-widest">
            RESTORING SESSION...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#050505] p-4 text-[#E5E5E5] select-none">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="relative w-full max-w-lg rounded-3xl border border-white/10 bg-[#0C0C0C] p-6 sm:p-10 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.95),inset_0_1px_1px_rgba(255,255,255,0.15)] space-y-6"
      >
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="relative mx-auto flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-b from-[#252525] to-[#121212] border border-white/20 shadow-[0_4px_16px_rgba(0,0,0,0.8),inset_0_1px_1px_rgba(255,255,255,0.2)]">
            <img
              src="/icons/app-icon-web.png"
              alt="Ray"
              className="h-12 w-12 object-contain drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]"
            />
          </div>
          <div className="flex items-center justify-center gap-2">
            <h1 className="font-serif text-2xl sm:text-3xl text-white font-light tracking-tight">
              Ray
            </h1>
          </div>
          <p className="text-xs text-[#888888] font-light">
            Enter your phone number or email and password to enter Ray.
          </p>
        </div>

        {/* Credentials Form */}
        <form onSubmit={handleFormLogin} className="space-y-4 pt-1">
          {/* Error message alert */}
          <AnimatePresence>
            {errorMessage && (
              <motion.div
                initial={{ opacity: 0, y: -5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-2.5"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>{errorMessage}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Identifier Input */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-mono uppercase text-[#AAAAAA]">
              Phone Number or Email
            </label>
            <div className="relative">
              <Phone className="absolute left-3.5 top-3 h-4 w-4 text-[#666666]" />
              <input
                type="text"
                required
                value={identifier}
                onChange={e => {
                  setIdentifier(e.target.value);
                  setSelectedAccountId(null);
                  setErrorMessage(null);
                }}
                placeholder="e.g. Phone Number or email"
                className="clay-input w-full h-11 pl-10 pr-3 text-xs text-white"
              />
            </div>
          </div>

          {/* Password Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-mono uppercase text-[#AAAAAA]">
                Sanctuary Password
              </label>
              <span className="text-[10px] text-[#777777] font-mono">
                Required for access
              </span>
            </div>
            <div className="relative">
              <Lock className="absolute left-3.5 top-3 h-4 w-4 text-[#666666]" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={e => {
                  setPassword(e.target.value);
                  setSelectedAccountId(null);
                  setErrorMessage(null);
                }}
                placeholder="Enter password..."
                className="clay-input w-full h-11 pl-10 pr-10 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-3 text-[#666666] hover:text-white transition-colors"
                tabIndex={-1}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isLoading}
            className="clay-btn clay-btn-primary w-full py-3 text-xs font-medium flex items-center justify-center gap-2 mt-4 shadow-lg"
          >
            <span>{isLoading ? 'Verifying Credentials...' : 'Unlock Sanctuary'}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </form>

        {/* Credentials Reference for Ray */}
        <div className="rounded-2xl bg-[#090909] border border-white/10 p-3.5 space-y-2.5 select-text">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#AAAAAA] flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-[#888888]" />
              Login Credentials
            </span>
            <span className="text-[10px] font-mono text-[#777777]">
              Tap to fill
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {LOGIN_ACCOUNTS.map(account => {
              const isSelected = selectedAccountId === account.id;
              return (
                <button
                  key={account.id}
                  type="button"
                  onClick={() => handleSelectAccount(account)}
                  className={`text-left rounded-xl border p-3 transition-all space-y-1.5 ${
                    isSelected
                      ? 'border-white/35 bg-white/[0.06] shadow-[0_0_0_1px_rgba(255,255,255,0.12)]'
                      : 'border-white/10 bg-[#111111] hover:border-white/20 hover:bg-[#151515]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-white flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-[#AAAAAA]" />
                      {account.name}
                    </span>
                    {isSelected ? (
                      <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                        <Check className="h-3 w-3" /> Filled
                      </span>
                    ) : (
                      <span className="text-[10px] font-mono text-[#777777] uppercase">
                        Partner 2
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 text-[11px] font-mono">
                    <div className="flex items-center justify-between gap-2 text-[#888888]">
                      <span>ID:</span>
                      <span className="text-[#E5E5E5]">{account.phoneNumber}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[#888888]">
                      <span>Email:</span>
                      <span className="text-[#CCCCCC] truncate">{account.email}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[#888888] pt-0.5 border-t border-white/5">
                      <span>Password:</span>
                      <span className="text-white font-semibold">{account.defaultPassword}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sanctuary Milestone Footnote */}
        <div className="p-3 rounded-2xl bg-[#090909] border border-white/5 text-[11px] text-[#777777] font-mono space-y-1 text-center">
          <div>❤️ Talking since: <strong className="text-white">Sep 24, 2026</strong></div>
          <div>💍 Relationship anniversary: <strong className="text-white">Sep 27, 2026</strong></div>
        </div>
      </motion.div>
    </div>
  );
}
