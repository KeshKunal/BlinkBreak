import { useCallback, useEffect, useRef, useState } from "react";
import type { AppSnapshot, UserSettings } from "./types";
import { sendRequest, type PageInfo, type ExtensionRequest } from "./messages";
import { applyAnimationPreference, applyTheme } from "./theme";
import { hasSiteAccess, removeSiteAccess, requestSiteAccess } from "./site-access";
import { usePageVisibilityLifecycle } from "./use-page-visibility";

export function useApp() {
  usePageVisibilityLifecycle();
  const [state, setState] = useState<AppSnapshot>();
  const [page, setPage] = useState<PageInfo>();
  const [access, setAccess] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const revision = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++revision.current;
    const [result, allowed] = await Promise.all([
      sendRequest({ type: "GET_APP_STATE" }),
      hasSiteAccess(),
    ]);
    if (!result.ok || !result.state) throw Error();
    if (current !== revision.current) return;
    setAccess(allowed);
    setPage(result.page);
    setState(result.state);
  }, []);
  useEffect(() => {
    let retry: number | undefined,
      cancelled = false;
    const reload = (attempt = 0) => {
      if (cancelled) return;
      window.clearTimeout(retry);
      refresh().catch(() => {
        if (cancelled) return;
        if (attempt < 4) retry = window.setTimeout(() => reload(attempt + 1), 350);
        else setError("Couldn’t connect to BlinkBreak. Reload the extension and try again.");
      });
    };
    // The page refreshes on focus. Hidden settings pages need no reads
    // when the minute sample changes storage.
    const change = () => {
      if (!document.hidden) reload();
    };
    if (!globalThis.chrome?.storage) {
      retry = window.setTimeout(
        () => setError("Open this page from the installed BlinkBreak extension."),
        0,
      );
      return () => window.clearTimeout(retry);
    }
    reload();
    chrome.storage.onChanged.addListener(change);
    chrome.permissions.onAdded.addListener(change);
    chrome.permissions.onRemoved.addListener(change);
    window.addEventListener("focus", change);
    return () => {
      cancelled = true;
      window.clearTimeout(retry);
      chrome.storage.onChanged.removeListener(change);
      chrome.permissions.onAdded.removeListener(change);
      chrome.permissions.onRemoved.removeListener(change);
      window.removeEventListener("focus", change);
    };
  }, [refresh]);
  const theme = state?.settings.theme,
    motion = state?.settings.animationPreference;
  useEffect(() => {
    if (theme) applyTheme(theme);
    if (motion) applyAnimationPreference(motion);
  }, [theme, motion]);
  useEffect(() => {
    if (!saved) return;
    const timeout = window.setTimeout(() => setSaved(false), 1800);
    return () => window.clearTimeout(timeout);
  }, [saved]);

  async function act(message: ExtensionRequest) {
    setError("");
    setBusy(true);
    try {
      const result = await sendRequest(message);
      if (!result.ok) {
        setError(result.error);
        return false;
      }
      if (result.state) {
        revision.current++;
        setState(result.state);
      }
      if (message.type === "UPDATE_SETTINGS") {
        setSaved(true);
        void refresh().catch(() => undefined);
      }
      return true;
    } catch {
      setError("Couldn’t save that change. Please try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  const update = (patch: Partial<UserSettings>) => act({ type: "UPDATE_SETTINGS", patch });
  async function changeAccess(enable: boolean) {
    setBusy(true);
    setError("");
    try {
      const changed = await (enable ? requestSiteAccess() : removeSiteAccess());
      if (!changed) {
        setError("Permission unchanged. You can still use the toolbar timer.");
        return false;
      }
      setAccess(enable);
      return await update({ smartInterruptionEnabled: enable });
    } catch {
      setError("Check site access in your browser’s extension settings.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { state, page, access, busy, error, saved, act, update, changeAccess };
}
