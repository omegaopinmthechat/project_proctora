"use client";

import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

type ConsentStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "PARTIAL";

export default function CookieBanner() {
  const [status, setStatus] = useState<ConsentStatus | null>(null);
  const [showCustomize, setShowCustomize] = useState(false);
  const [preferences, setPreferences] = useState({
    necessary: true,
    analytics: false,
    marketing: false,
  });

  useEffect(() => {
    // Fetch current consent state
    fetch(`${API}/api/consent`, { credentials: "include" })
      .then((res) => res.json())
      .then((json) => {
        if (json?.data) {
          setStatus(json.data.status);
          if (json.data.preferences) {
            setPreferences((prev) => ({ ...prev, ...json.data.preferences }));
          }
        }
      })
      .catch(() => {
        // Silently ignore network errors for cookie banner
      });
  }, []);

  const saveConsent = async (prefs: { necessary: boolean; analytics: boolean; marketing: boolean }) => {
    try {
      const res = await fetch(`${API}/api/consent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(prefs),
      });
      const json = await res.json();
      if (json?.data) {
        setStatus(json.data.status);
        setShowCustomize(false);
      }
    } catch (err) {
      console.error("Failed to save consent", err);
    }
  };

  const handleAcceptAll = () => saveConsent({ necessary: true, analytics: true, marketing: true });
  const handleRejectAll = () => saveConsent({ necessary: true, analytics: false, marketing: false });
  const handleSaveCustom = () => saveConsent(preferences);

  // If status is not PENDING, we don't show the banner
  if (status !== "PENDING") {
    return null;
  }

  return (
    <>
      <div className="fixed bottom-4 left-4 right-4 md:left-auto md:right-8 md:w-[420px] bg-surface-container-lowest border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] rounded-2xl p-6 z-50 flex flex-col gap-4">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="material-symbols-outlined text-secondary">cookie</span>
            <h3 className="font-headline-sm text-headline-sm text-on-surface">We value your privacy</h3>
          </div>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            We use cookies to enhance your browsing experience, serve personalized ads or content, and analyze our traffic. By clicking &quot;Accept All&quot;, you consent to our use of cookies.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <button onClick={handleAcceptAll} className="w-full sm:flex-1 bg-primary-container text-on-surface font-label-md font-bold py-2.5 rounded-full hover:opacity-90 transition-opacity border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px]">
            Accept All
          </button>
          <button onClick={handleRejectAll} className="w-full sm:flex-1 bg-surface-container-high text-on-surface font-label-md font-bold py-2.5 rounded-full hover:bg-surface-container-highest transition-colors border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px]">
            Reject All
          </button>
        </div>
        <button onClick={() => setShowCustomize(true)} className="text-secondary font-label-sm font-bold hover:underline self-center uppercase tracking-wide">
          Customize Preferences
        </button>
      </div>

      {showCustomize && (
        <div className="fixed inset-0 bg-on-surface/50 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border-2 border-on-surface shadow-[6px_6px_0px_#1c1a24] rounded-2xl p-6 md:w-[500px] w-full max-w-lg flex flex-col gap-6">
            <div>
              <h3 className="font-headline-md text-headline-md text-on-surface mb-2">Customize Consent</h3>
              <p className="font-body-sm text-on-surface-variant">Manage your cookie preferences below.</p>
            </div>
            
            <div className="flex flex-col gap-4">
              <label className="flex items-center justify-between p-4 border-2 border-on-surface/20 rounded-xl bg-surface-container/50 opacity-70">
                <div className="pr-4">
                  <div className="font-label-md text-on-surface font-bold">Necessary</div>
                  <div className="font-body-sm text-on-surface-variant text-sm mt-1">Required for the site to function properly. Cannot be disabled.</div>
                </div>
                <input type="checkbox" checked disabled className="w-5 h-5 accent-secondary" />
              </label>

              <label className="flex items-center justify-between p-4 border-2 border-on-surface/20 rounded-xl bg-surface-container hover:bg-surface-container-high cursor-pointer transition-colors">
                <div className="pr-4">
                  <div className="font-label-md text-on-surface font-bold">Analytics</div>
                  <div className="font-body-sm text-on-surface-variant text-sm mt-1">Helps us improve our website by collecting and reporting information on how you use it.</div>
                </div>
                <input 
                  type="checkbox" 
                  checked={preferences.analytics} 
                  onChange={(e) => setPreferences(prev => ({ ...prev, analytics: e.target.checked }))}
                  className="w-5 h-5 accent-secondary" 
                />
              </label>

              <label className="flex items-center justify-between p-4 border-2 border-on-surface/20 rounded-xl bg-surface-container hover:bg-surface-container-high cursor-pointer transition-colors">
                <div className="pr-4">
                  <div className="font-label-md text-on-surface font-bold">Marketing</div>
                  <div className="font-body-sm text-on-surface-variant text-sm mt-1">Used to track visitors across websites to display relevant and engaging advertisements.</div>
                </div>
                <input 
                  type="checkbox" 
                  checked={preferences.marketing} 
                  onChange={(e) => setPreferences(prev => ({ ...prev, marketing: e.target.checked }))}
                  className="w-5 h-5 accent-secondary" 
                />
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button onClick={() => setShowCustomize(false)} className="px-6 py-2.5 font-label-md font-bold border-2 border-on-surface rounded-full hover:bg-surface-container shadow-[2px_2px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] transition-all">
                Cancel
              </button>
              <button onClick={handleSaveCustom} className="px-6 py-2.5 font-label-md font-bold bg-primary-container text-on-surface border-2 border-on-surface rounded-full hover:opacity-90 shadow-[2px_2px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] transition-all">
                Save My Choices
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
