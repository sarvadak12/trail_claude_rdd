import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Runs an async API loader and tracks loading / success / error state.
 * `deps` re-runs the loader (same contract as useEffect deps).
 */
export default function useApi(loader, deps = [], { enabled = true } = {}) {
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const [state, setState] = useState({ status: enabled ? "loading" : "idle", data: null, error: null });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setState({ status: "idle", data: null, error: null });
      return undefined;
    }
    let cancelled = false;
    setState((previous) => ({ ...previous, status: "loading", error: null }));
    Promise.resolve()
      .then(() => loaderRef.current())
      .then((data) => {
        if (!cancelled) setState({ status: "success", data, error: null });
      })
      .catch((error) => {
        if (!cancelled) setState({ status: "error", data: null, error });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, nonce, ...deps]);

  const reload = useCallback(() => setNonce((current) => current + 1), []);

  return {
    status: state.status,
    data: state.data,
    error: state.error,
    reload,
    isLoading: state.status === "loading",
  };
}