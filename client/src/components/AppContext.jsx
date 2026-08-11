import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { apiFetch } from "../lib/api.js";
import { setSpeechRatePreset } from "../lib/audio.js";

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [settings, setSettings] = useState({
    theme: "unicorn",
    preferredViewport: "ipad-landscape",
    appName: "Early Minds",
    speechRate: "slow",
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  async function refreshSettings() {
    const data = await apiFetch("/api/settings");
    setSettings((prev) => ({ ...prev, ...data }));
    setSpeechRatePreset(data.speechRate || "slow");
    return data;
  }

  useEffect(() => {
    refreshSettings()
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", settings.theme || "unicorn");
  }, [settings.theme]);

  useEffect(() => {
    setSpeechRatePreset(settings.speechRate || "slow");
  }, [settings.speechRate]);

  const value = useMemo(
    () => ({
      settings,
      setSettings,
      refreshSettings,
      loading,
      error,
      async updateSettings(patch) {
        const data = await apiFetch("/api/settings", {
          method: "PUT",
          body: JSON.stringify(patch),
        });
        await refreshSettings();
        return data;
      },
    }),
    [settings, loading, error],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
