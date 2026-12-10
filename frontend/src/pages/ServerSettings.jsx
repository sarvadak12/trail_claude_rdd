import { useState } from "react";
import { Link } from "react-router-dom";
import { API_BASE_URL, DEFAULT_API_BASE, SERVER_KEY } from "@/services/api";

/** Lets the mobile app (or a tester) point RoadWatch at a different backend, e.g. a laptop on the same Wi-Fi. */
export default function ServerSettings() {
  const [value, setValue] = useState(API_BASE_URL);
  const [status, setStatus] = useState("");

  async function test(url) {
    setStatus("Checking…");
    try {
      const res = await fetch(`${url.replace(/\/+$/, "")}/`, { signal: AbortSignal.timeout(8000) });
      setStatus(res.ok ? "Connected. The server answered." : `The server answered with error ${res.status}.`);
      return res.ok;
    } catch {
      setStatus("No answer. Check the address, that the server is running, and that the phone is on the same network.");
      return false;
    }
  }

  async function save(e) {
    e.preventDefault();
    const url = value.trim().replace(/\/+$/, "");
    if (!/^https?:\/\//.test(url)) { setStatus("Start the address with http:// or https://"); return; }
    if (await test(url)) {
      window.localStorage.setItem(SERVER_KEY, url);
      window.location.replace("/");
    }
  }

  function reset() {
    window.localStorage.removeItem(SERVER_KEY);
    window.location.replace("/");
  }

  return <main className="min-h-screen bg-background px-5 py-16 text-foreground sm:px-8">
    <div className="mx-auto max-w-xl">
      <Link to="/" className="text-sm font-semibold text-muted-foreground hover:text-foreground">← Back to RoadWatch</Link>
      <h1 className="mt-10 text-4xl font-medium tracking-[-.03em]">Server connection</h1>
      <p className="mt-4 text-muted-foreground">RoadWatch sends photos to this server for analysis. To use a laptop on the same Wi-Fi, enter its address, for example <code>http://192.168.1.5:8000</code>.</p>
      <form onSubmit={save} className="mt-8 space-y-4">
        <label className="block text-sm font-semibold" htmlFor="server">Server address</label>
        <input id="server" value={value} onChange={(e) => setValue(e.target.value)} inputMode="url" autoCapitalize="off" autoCorrect="off"
          className="w-full rounded-xl border border-border bg-card px-4 py-3 text-base" />
        <div className="flex flex-wrap gap-3">
          <button type="submit" className="rounded-full bg-primary px-5 py-2.5 font-semibold text-primary-foreground">Test and save</button>
          <button type="button" onClick={() => test(value)} className="rounded-full border border-border px-5 py-2.5 font-semibold">Test only</button>
          <button type="button" onClick={reset} className="rounded-full border border-border px-5 py-2.5 font-semibold">Use default</button>
        </div>
        {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
        <p className="text-xs text-muted-foreground">Default: {DEFAULT_API_BASE}</p>
      </form>
    </div>
  </main>;
}
