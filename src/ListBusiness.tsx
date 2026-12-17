import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabaseClient";

// ---- Settings: paste your values here ----
const SUBMIT_URL = "https://YOUR-PROJECT-REF.supabase.co/functions/v1/submit-vendor";
const TURNSTILE_SITE_KEY = "YOUR_TURNSTILE_SITE_KEY";
const ADMIN_WHATSAPP = "2348000000000"; // your WhatsApp number, country code first, no +
const LEVELS = ["100", "200", "300", "400", "500"];
const SHOW_PARTNER = true; // set to false if you deploy before he confirms in writing

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "0.75rem 1rem", borderRadius: 12, background: "oklch(0.2 0.02 250)",
  border: "1px solid rgba(255,255,255,0.1)", color: "oklch(0.95 0.01 180)", fontSize: "0.9rem", outline: "none", marginTop: 6,
};
const labelStyle: React.CSSProperties = {
  fontSize: "0.7rem", textTransform: "uppercase", letterSpacing: "0.08em", color: "oklch(0.62 0.02 250)", display: "block", marginTop: 14,
};
const fileStyle: React.CSSProperties = { marginTop: 6, color: "oklch(0.75 0.02 250)", fontSize: "0.8rem" };
const hintStyle: React.CSSProperties = { display: "block", marginTop: 4, fontSize: "0.72rem", color: "oklch(0.55 0.02 250)" };

declare global {
  interface Window { turnstile?: any }
}

// Loads Cloudflare Turnstile and renders the widget into a div.
function useTurnstile(siteKey: string) {
  const ref = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [token, setToken] = useState("");

  useEffect(() => {
    let cancelled = false;
    const render = () => {
      if (cancelled || !ref.current || !window.turnstile || widgetId.current) return;
      widgetId.current = window.turnstile.render(ref.current, {
        sitekey: siteKey,
        theme: "dark",
        callback: (t: string) => setToken(t),
        "expired-callback": () => setToken(""),
        "error-callback": () => setToken(""),
      });
    };
    if (window.turnstile) {
      render();
    } else {
      let script = document.querySelector<HTMLScriptElement>('script[src^="https://challenges.cloudflare.com/turnstile"]');
      if (!script) {
        script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
        script.async = true;
        document.head.appendChild(script);
      }
      script.addEventListener("load", render);
    }
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey]);

  const reset = () => {
    setToken("");
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
  };
  return { ref, token, reset };
}

type Form = {
  brand_name: string;
  products: string;
  hashtags: string;
  whatsapp: string;
  school_reg_no: string;
  level: string;
  faculty: string;
  consent: boolean;
};
const EMPTY: Form = {
  brand_name: "", products: "", hashtags: "", whatsapp: "", school_reg_no: "", level: "", faculty: "", consent: false,
};

// ── Public form: students list their business ─────────────────────────────────
export function ListBusinessForm({ onBack }: { onBack: () => void }) {
  const [f, setF] = useState<Form>(EMPTY);
  const [logo, setLogo] = useState<File | null>(null);
  const [productPhotos, setProductPhotos] = useState<File[]>([]);
  const [idPhoto, setIdPhoto] = useState<File | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [waLink, setWaLink] = useState<string | null>(null);
  const turnstile = useTurnstile(TURNSTILE_SITE_KEY);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setF((prev) => ({ ...prev, [key]: value }));

  const submit = async () => {
    const problems: string[] = [];
    if (!f.brand_name.trim()) problems.push("brand name");
    if (!f.products.trim()) problems.push("what you sell");
    if (!f.whatsapp.trim()) problems.push("WhatsApp number");
    if (!f.school_reg_no.trim()) problems.push("school registration number");
    if (!f.level) problems.push("level");
    if (!f.faculty.trim()) problems.push("faculty");
    if (!logo) problems.push("logo");
    if (productPhotos.length < 1) problems.push("at least 1 product photo");
    if (!idPhoto) problems.push("student ID photo");
    if (problems.length) {
      setMessage({ tone: "err", text: "Please add: " + problems.join(", ") + "." });
      return;
    }

    const tagCount = f.hashtags.split(/[\s,]+/).filter((t) => t.replace(/^#+/, "").length >= 2).length;
    if (tagCount < 3) return setMessage({ tone: "err", text: "Add at least 3 hashtags." });
    if (productPhotos.length > 5) return setMessage({ tone: "err", text: "Upload at most 5 product photos." });
    if (!f.consent) return setMessage({ tone: "err", text: "Tick the box to agree to receive updates." });
    if (!turnstile.token) return setMessage({ tone: "err", text: "Please complete the security check." });

    setSubmitting(true);
    setMessage(null);
    setWaLink(null);
    const fd = new FormData();
    fd.append("brand_name", f.brand_name.trim());
    fd.append("products", f.products.trim());
    fd.append("hashtags", f.hashtags);
    fd.append("whatsapp", f.whatsapp.trim());
    fd.append("school_reg_no", f.school_reg_no.trim());
    fd.append("level", f.level);
    fd.append("faculty", f.faculty.trim());
    fd.append("consent_broadcast", f.consent ? "true" : "false");
    fd.append("logo", logo as File);
    productPhotos.forEach((p) => fd.append("product_photos", p));
    fd.append("id_photo", idPhoto as File);
    fd.append("cf-turnstile-response", turnstile.token);

    try {
      const res = await fetch(SUBMIT_URL, { method: "POST", body: fd });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Could not submit. Try again.");
      setMessage({ tone: "ok", text: "Submitted! FUD Hub will review your listing. It appears once approved." });
      setWaLink(`https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent("Hi, I just submitted my listing on FUD Hub: " + f.brand_name.trim())}`);
      setF(EMPTY);
      setLogo(null);
      setProductPhotos([]);
      setIdPhoto(null);
      setFormKey((k) => k + 1);
      turnstile.reset();
    } catch (e: any) {
      setMessage({ tone: "err", text: e.message || "Network problem. Try again." });
      turnstile.reset();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden" style={{ background: "oklch(0.18 0.02 250)" }}>
      <header style={{ position: "sticky", top: 0, zIndex: 40, background: "oklch(0.18 0.02 250 / 0.9)", backdropFilter: "blur(10px)", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
        <div className="mx-auto max-w-2xl px-6 py-4 flex items-center gap-3">
          <button onClick={onBack} style={{ padding: "8px 14px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.12)", background: "rgba(255,255,255,0.04)", color: "oklch(0.9 0.01 180)", fontSize: "0.85rem", fontWeight: 600, cursor: "pointer" }}>← Back</button>
          <img src="/embiem-logo.png" alt="EMBIEM" style={{ width: 36, height: 36, borderRadius: 10, objectFit: "cover" }} />
          <span className="font-display font-semibold tracking-tight">FUD Hub</span>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-6" style={{ paddingTop: "2.5rem", paddingBottom: "4rem" }}>
        <h1 className="text-3xl font-display font-bold tracking-tight">List your business</h1>
        <p className="mt-2 text-sm text-muted-foreground">For FUD students. Fill this in once. Your listing is reviewed before it goes live.</p>

        {/* Partner block: set SHOW_PARTNER to false if you deploy before he confirms in writing */}
        {SHOW_PARTNER && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 16, padding: "12px 14px", borderRadius: 14, border: "1px solid rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.03)" }}>
            <img src="/partner-logo.jpg" alt="Partner logo" style={{ width: 48, height: 48, borderRadius: 8, objectFit: "contain" }} />
            <span style={{ fontSize: "0.8rem", color: "oklch(0.75 0.02 250)" }}>In partnership with the FUD SUG Sales Office</span>
          </div>
        )}

        <div key={formKey} className="glass-card rounded-2xl p-6 sm:p-8" style={{ marginTop: "2rem" }}>
          <label style={labelStyle}>Brand name</label>
          <input value={f.brand_name} maxLength={60} onChange={(e) => set("brand_name", e.target.value)} placeholder="e.g. Sweet Corner" style={inputStyle} />

          <label style={labelStyle}>What you sell</label>
          <textarea value={f.products} maxLength={500} rows={3} onChange={(e) => set("products", e.target.value)} placeholder="e.g. Shawarma, milkshakes, small chops" style={{ ...inputStyle, resize: "vertical" }} />

          <label style={labelStyle}>Hashtags (at least 3)</label>
          <input value={f.hashtags} onChange={(e) => set("hashtags", e.target.value)} placeholder="#fudfood #shawarma #campus" style={inputStyle} />
          <span style={hintStyle}>Separate with spaces or commas.</span>

          <label style={labelStyle}>Logo</label>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setLogo(e.target.files?.[0] ?? null)} style={fileStyle} />
          <span style={hintStyle}>JPG, PNG or WebP, under 5 MB.</span>

          <label style={labelStyle}>Product photos (1 to 5)</label>
          <input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(e) => setProductPhotos(Array.from(e.target.files ?? []))} style={fileStyle} />
          <span style={hintStyle}>JPG, PNG or WebP, under 5 MB each.</span>

          <label style={labelStyle}>WhatsApp number</label>
          <input value={f.whatsapp} type="tel" onChange={(e) => set("whatsapp", e.target.value)} placeholder="e.g. 08012345678" style={inputStyle} />

          <label style={labelStyle}>School registration number</label>
          <input value={f.school_reg_no} onChange={(e) => set("school_reg_no", e.target.value)} placeholder="Your FUD reg number" style={inputStyle} />

          <label style={labelStyle}>Level</label>
          <select value={f.level} onChange={(e) => set("level", e.target.value)} style={inputStyle}>
            <option value="">Choose your level</option>
            {LEVELS.map((l) => <option key={l} value={l}>{l} Level</option>)}
          </select>

          <label style={labelStyle}>Faculty</label>
          <input value={f.faculty} maxLength={80} onChange={(e) => set("faculty", e.target.value)} placeholder="e.g. Faculty of Agriculture" style={inputStyle} />

          <label style={labelStyle}>Photo of your student ID</label>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setIdPhoto(e.target.files?.[0] ?? null)} style={fileStyle} />
          <span style={hintStyle}>Only the FUD Hub team sees this. It is used to verify you are a student and is never shown publicly.</span>

          <label style={{ ...labelStyle, display: "flex", gap: 10, alignItems: "flex-start", textTransform: "none", letterSpacing: 0, fontSize: "0.85rem", color: "oklch(0.75 0.02 250)" }}>
            <input type="checkbox" checked={f.consent} onChange={(e) => set("consent", e.target.checked)} style={{ marginTop: 3, width: 16, height: 16, accentColor: "oklch(0.78 0.19 155)" }} />
            <span>I agree that FUD Hub may message me on WhatsApp about my listing and campus updates. I can stop at any time by replying STOP.</span>
          </label>
        </div>

        <div ref={turnstile.ref} style={{ marginTop: 16 }} />

        {message && (
          <p style={{ color: message.tone === "ok" ? "oklch(0.78 0.19 155)" : "#f87171", fontSize: "0.85rem", marginTop: 14 }}>{message.text}</p>
        )}

        {waLink && (
          <a href={waLink} target="_blank" rel="noopener noreferrer" style={{ display: "block", textAlign: "center", marginTop: 14, padding: "0.9rem", borderRadius: 14, border: "1px solid rgba(0,171,87,0.5)", color: "oklch(0.78 0.19 155)", fontWeight: 700, textDecoration: "none" }}>
            💬 Text us on WhatsApp
          </a>
        )}

        <button onClick={submit} disabled={submitting} style={{ marginTop: 20, width: "100%", padding: "0.95rem", borderRadius: 14, border: "none", background: "oklch(0.78 0.19 155)", color: "oklch(0.15 0.02 250)", fontWeight: 700, fontSize: "0.95rem", cursor: "pointer", opacity: submitting ? 0.6 : 1 }}>
          {submitting ? "Submitting..." : "Submit for approval"}
        </button>
      </main>
    </div>
  );
}

// ── Admin: pending submissions (admins only) ──────────────────────────────────
type Submission = {
  id: string;
  brand_name: string;
  products: string;
  hashtags: string[];
  whatsapp: string;
  school_reg_no: string;
  level: string;
  faculty: string;
  logo_url: string | null;
  product_photo_urls: string[];
  id_photo_path: string;
  consent_broadcast: boolean;
  created_at: string;
};

export function VendorApprovalsPanel() {
  const [items, setItems] = useState<Submission[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [needsLogin, setNeedsLogin] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const load = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      setNeedsLogin(true);
      setItems([]);
      return;
    }
    setNeedsLogin(false);
    const { data, error } = await supabase
      .from("vendor_submissions")
      .select("id, brand_name, products, hashtags, whatsapp, school_reg_no, level, faculty, logo_url, product_photo_urls, id_photo_path, consent_broadcast, created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: false });
    if (error) { setError(error.message); return; }
    setError("");
    setItems((data || []) as Submission[]);
  };
  useEffect(() => { load(); }, []);

  const signIn = async () => {
    setError("");
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) { setError(error.message); return; }
    setPassword("");
    load();
  };

  const viewId = async (s: Submission) => {
    const { data, error } = await supabase.storage.from("vendor-private").createSignedUrl(s.id_photo_path, 120);
    if (error || !data) { alert("Could not open the ID photo: " + (error?.message ?? "unknown error")); return; }
    window.open(data.signedUrl, "_blank", "noopener");
  };

  const decide = async (s: Submission, status: "approved" | "rejected") => {
    setBusy(s.id);
    const { data: { user } } = await supabase.auth.getUser();
    if (status === "approved") {
      const { error } = await supabase.from("vendors").insert({
        name: s.brand_name,
        description: s.products,
        phone: s.whatsapp,
        hashtags: s.hashtags,
        logo_url: s.logo_url,
        image_url: s.product_photo_urls[0] ?? null,
        reg_number: s.school_reg_no,
        verified: true,
      });
      if (error) { setBusy(null); alert("Approve failed: " + error.message); return; }
    }
    const { error } = await supabase
      .from("vendor_submissions")
      .update({ status, reviewed_by: user?.id ?? null, reviewed_at: new Date().toISOString() })
      .eq("id", s.id);
    setBusy(null);
    if (error) { alert("Update failed: " + error.message); return; }
    setItems((prev) => prev.filter((x) => x.id !== s.id));
    if (status === "approved") window.dispatchEvent(new Event("vendors-changed"));
  };

  return (
    <div className="reveal glass-card rounded-2xl p-6 sm:p-8" style={{ marginBottom: "2.5rem" }}>
      <h3 className="text-lg font-display font-semibold mb-1">🧾 Pending Vendor Submissions</h3>
      <p className="text-sm text-muted-foreground mb-6">Approve to publish on the site.</p>
      {needsLogin && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 20 }}>
          <p className="text-sm text-muted-foreground">Sign in with your admin account to see submissions.</p>
          <input type="email" placeholder="Admin email" value={email} onChange={(e) => setEmail(e.target.value)} style={inputStyle} />
          <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} style={inputStyle} />
          <button onClick={signIn} style={{ padding: "0.75rem", borderRadius: 12, border: "none", background: "oklch(0.78 0.19 155)", color: "oklch(0.15 0.02 250)", fontWeight: 700, cursor: "pointer" }}>Sign in</button>
        </div>
      )}
      {error && <p className="text-sm" style={{ color: "#f87171" }}>{error}</p>}
      {!needsLogin && !error && items.length === 0 && <p className="text-sm text-muted-foreground">No pending submissions.</p>}
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {items.map((s) => (
          <div key={s.id} style={{ display: "flex", gap: 12, padding: 12, borderRadius: 14, border: "1px solid rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.03)" }}>
            {s.logo_url && <img src={s.logo_url} alt="Logo" style={{ width: 56, height: 56, borderRadius: 10, objectFit: "cover", flexShrink: 0 }} />}
            {s.product_photo_urls[0] && <img src={s.product_photo_urls[0]} alt={s.brand_name} style={{ width: 56, height: 56, borderRadius: 10, objectFit: "cover", flexShrink: 0 }} />}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, color: "oklch(0.97 0.01 180)" }}>{s.brand_name}</div>
              <div style={{ fontSize: "0.75rem", color: "oklch(0.62 0.02 250)" }}>{s.level} Level · {s.faculty} · Reg: {s.school_reg_no}</div>
              <div style={{ fontSize: "0.75rem", color: "oklch(0.62 0.02 250)" }}>{s.whatsapp} · Broadcast consent: {s.consent_broadcast ? "Yes" : "No"}</div>
              <div style={{ fontSize: "0.8rem", color: "oklch(0.75 0.02 250)", marginTop: 4 }}>{s.products}</div>
              <div style={{ fontSize: "0.75rem", color: "oklch(0.62 0.02 250)", marginTop: 4 }}>{s.hashtags.map((t) => "#" + t).join(" ")}</div>
              <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                <button disabled={busy === s.id} onClick={() => viewId(s)} style={{ padding: "0.5rem 0.9rem", borderRadius: 10, border: "1px solid rgba(255,255,255,0.15)", background: "transparent", color: "oklch(0.8 0.02 250)", fontWeight: 600, fontSize: "0.8rem", cursor: "pointer" }}>🪪 View ID</button>
                <button disabled={busy === s.id} onClick={() => decide(s, "approved")} style={{ padding: "0.5rem 0.9rem", borderRadius: 10, border: "none", background: "oklch(0.72 0.21 152)", color: "oklch(0.12 0.02 160)", fontWeight: 700, fontSize: "0.8rem", cursor: "pointer" }}>✅ Approve</button>
                <button disabled={busy === s.id} onClick={() => decide(s, "rejected")} style={{ padding: "0.5rem 0.9rem", borderRadius: 10, border: "1px solid rgba(255,255,255,0.15)", background: "transparent", color: "oklch(0.8 0.02 250)", fontWeight: 600, fontSize: "0.8rem", cursor: "pointer" }}>Reject</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}