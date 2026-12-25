import React, { useState } from 'react';
import { Lock, ShieldCheck, Wrench } from 'lucide-react';
import { useLBF } from '../lib/store';
import { LBF_CONTACT } from '../types/lbf';

const HERO_IMG = '/assets/aistudio/images__2__295312ff.jpeg';
const LOGO_IMG = '/assets/aistudio/images_6deecd71.jpeg';

export const LoginGate: React.FC = () => {
  const { authReady, needsSetup, serverReachable, setupInitialAdmin, login, resetPasswordWithCode, refreshAuthStatus } = useLBF();

  const [resetMode, setResetMode] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (needsSetup) {
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      const res = await setupInitialAdmin(name, email, password);
      setSubmitting(false);
      if (!res.ok) setError(res.error || 'Could not create administrator account.');
      return;
    }

    if (resetMode) {
      if (password.length < 8) {
        setError('New password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      const res = await resetPasswordWithCode(email, resetCode, password);
      setSubmitting(false);
      if (!res.ok) {
        setError(res.error || 'Invalid or expired reset code.');
        return;
      }
      setResetMode(false);
      setResetCode('');
      setPassword('');
      setConfirmPassword('');
      setNotice('Password updated. Sign in below with your new password.');
      return;
    }

    setSubmitting(true);
    const res = await login(email, password);
    setSubmitting(false);
    if (!res.ok) setError(res.error || 'Invalid email or password.');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F7F8] dark:bg-[#0B0F14] text-slate-600 dark:text-slate-300 text-sm">
        Loading LBF Solutions portal…
      </div>
    );
  }

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F6F7F8] dark:bg-[#0B0F14]">
      {/* Left Brand / Photography Panel */}
      <div className="lg:col-span-6 relative min-h-[260px] lg:min-h-screen bg-slate-950 overflow-hidden flex flex-col justify-between p-8 md:p-12">
        {!imgFailed ? (
          <img
            src={HERO_IMG}
            alt="LBF Solutions heavy mobile line boring workshop"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 to-slate-950 flex items-center justify-center">
            <Wrench className="w-16 h-16 text-amber-500/40" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/55 to-slate-950/40" />

        <div className="relative z-10 flex items-center gap-3">
          <img
            src={LOGO_IMG}
            alt="LBF Line Boring & Fabrication Solutions logo"
            className="h-12 w-12 rounded-lg object-contain bg-white p-1 shrink-0"
          />
          <div>
            <p className="font-display text-xl font-bold tracking-tight text-white">
              {LBF_CONTACT.company}
            </p>
            <p className="text-xs text-slate-300">
              Carlton Road, Harare, Zimbabwe, 17032
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-3 mt-12">
          <h1 className="font-display text-2xl md:text-4xl font-bold text-white leading-tight [text-wrap:balance]">
            Heavy mobile line boring and fabrication control.
          </h1>
          <p className="text-sm text-slate-200 leading-relaxed">
            {LBF_CONTACT.tagline}. Sign in with your assigned role to access fleet tolerances, automated tax invoicing, workbooks, engineering calculators, and system administration.
          </p>
          <div className="pt-2 text-xs text-slate-300 font-mono tabular-nums">
            Tel: {LBF_CONTACT.phone} · WhatsApp: {LBF_CONTACT.whatsapp}
          </div>
        </div>
      </div>

      {/* Right Authentication Form */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 md:p-12">
        <div className="w-full max-w-md bg-white dark:bg-[#121820] border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-6">
          <div>
            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#B45309] dark:text-amber-400">
                {needsSetup ? <ShieldCheck className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                {needsSetup ? 'First-Run Administrator Setup' : 'Role-Protected Portal Access'}
              </div>
              <img
                src={LOGO_IMG}
                alt="LBF Solutions"
                className="h-9 w-9 rounded-md object-contain bg-white p-0.5 border border-slate-200 dark:border-slate-700 shrink-0"
              />
            </div>
            <h2 className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
              {needsSetup ? 'Claim Admin Account' : resetMode ? 'Reset Password' : 'Sign in to LBF Solutions'}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {needsSetup
                ? 'No administrator exists yet on this server. Create the first Administrator account to lock setup and add team roles.'
                : resetMode
                ? 'Enter the single-use 8-character reset code generated by your Administrator.'
                : 'Enter your staff email and password to open your role-authorized workspace.'}
            </p>
          </div>

          {!serverReachable && (
            <div className="p-3.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 space-y-2">
              <p>Cannot reach the local LBF server. Start the server (double-click <code className="font-mono">start-lbf.bat</code> or run <code className="font-mono">npm start</code>) to verify your account.</p>
              <button
                type="button"
                onClick={() => void refreshAuthStatus()}
                className="font-medium underline underline-offset-2 cursor-pointer"
              >
                Retry connection
              </button>
            </div>
          )}

          {notice && (
            <div className="p-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-medium text-emerald-800 dark:text-emerald-200">
              {notice}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-xs font-medium text-red-800 dark:text-red-200">
              {error}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {needsSetup && (
              <div>
                <label htmlFor="setup-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Full Name
                </label>
                <input
                  id="setup-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Tatenda Moyo"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@lbfsolutions.co.zw"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>

            {resetMode && !needsSetup && (
              <div>
                <label htmlFor="reset-code" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  One-Time Reset Code
                </label>
                <input
                  id="reset-code"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value.toUpperCase())}
                  placeholder="8-character code (e.g. K7M4P9XR)"
                  className="w-full px-3.5 py-2.5 text-sm font-mono tracking-wider uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {resetMode && !needsSetup ? 'New Password' : 'Password'}
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={needsSetup || resetMode ? 8 : 1}
                autoComplete={needsSetup || resetMode ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={needsSetup || resetMode ? 'Minimum 8 characters' : 'Enter your password'}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>

            {(needsSetup || resetMode) && (
              <div>
                <label htmlFor="setup-confirm" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Confirm Password
                </label>
                <input
                  id="setup-confirm"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !serverReachable}
              className="w-full py-2.5 px-4 rounded-lg bg-[#B45309] hover:bg-[#92400E] disabled:opacity-50 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              {submitting
                ? needsSetup
                  ? 'Creating Admin Account…'
                  : resetMode
                  ? 'Resetting Password…'
                  : 'Signing in…'
                : needsSetup
                ? 'Create Administrator & Open Portal'
                : resetMode
                ? 'Update Password'
                : 'Sign In'}
            </button>

            {!needsSetup && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setResetMode((v) => !v);
                    setError(null);
                    setNotice(null);
                    setPassword('');
                    setConfirmPassword('');
                  }}
                  className="text-xs font-medium text-[#B45309] hover:text-[#92400E] dark:text-amber-400 cursor-pointer"
                >
                  {resetMode ? 'Back to Sign In' : 'Have a reset code?'}
                </button>
              </div>
            )}
          </form>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-500 dark:text-slate-400">
            <p className="font-medium text-slate-700 dark:text-slate-300">Role-level access enforced:</p>
            <p>
              Administrator (full access) · Workshop Manager (operations & logs) · Accounts (invoicing & balances) · Field Technician (fleet bores & calculators, financial data hidden).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
