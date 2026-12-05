"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUpRight, Check, Clock3, GraduationCap, Layers, Globe2, Tag, X, ShieldCheck, BookOpen, type LucideIcon } from "lucide-react";
import { RazorpayButton } from "@/components/payment/razorpay-button";
import { examLook } from "@/components/courses/exams";
import { useAuth } from "@/lib/auth";
import api from "@/lib/api";
import toast from "react-hot-toast";

type BillingCycle = "monthly" | "quarterly" | "yearly";
interface Plan { id: string; name: string; monthlyPrice?: number; quarterlyPrice?: number; yearlyPrice?: number; features?: string[]; classSelection?: number; exam?: string | null; examName?: string | null }
interface ClassInfo { id: string; name: string }
const PLAN_ORDER = ["SINGLE_CLASS", "DUAL_CLASS", "FULL_ACCESS"];
const PLAN_META: Record<string, { tagline: string; icon: LucideIcon; classes: number; popular?: boolean }> = {
  SINGLE_CLASS: { tagline: "A focused start for your school year.", icon: GraduationCap, classes: 1 },
  DUAL_CLASS: { tagline: "Build on what you know. See what’s next.", icon: Layers, classes: 2, popular: true },
  FULL_ACCESS: { tagline: "Room for every question and possibility.", icon: Globe2, classes: 0 },
};
const CHOICES_KEY = "vl_pricing_choices";
function extractCode(input: string) {
  const value = input.trim();
  if (!/^https?:\/\//i.test(value)) return value.toUpperCase();
  try { const url = new URL(value); return (url.searchParams.get("ref") || url.searchParams.get("coupon") || url.searchParams.get("code") || url.pathname.split("/").filter(Boolean).pop() || "").trim().toUpperCase(); }
  catch { return value.toUpperCase(); }
}

export default function PricingPage() {
  const router = useRouter();
  const { isAuthenticated, hydrate } = useAuth();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [cycle, setCycle] = useState<BillingCycle>("yearly");
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState<{ code: string; discountPercent: number; applicablePlans: string[] } | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(false);
    try {
      const { data } = await api.get("/subscription/plans");
      setPlans(data.data?.plans || []);
      setClasses(((data.data?.classes || []) as ClassInfo[]).filter(c => /\b(9|10|11|12)\b/.test(c.name)));
    } catch { setError(true); }
    finally { setLoading(false); }
  }, []);
  const applyCoupon = useCallback(async (raw: string, silent = false) => {
    const code = extractCode(raw);
    if (!code) return;
    setCouponInput(code);
    // Coupon validation requires a signed-in account. Remember the entered code
    // through the auth transition without displaying an unverified discount.
    if (!useAuth.getState().isAuthenticated) return;
    setCheckingCoupon(true);
    try {
      const { data } = await api.get(`/subscription/validate-coupon?code=${encodeURIComponent(code)}`);
      const result = data.data;
      if (result?.valid) {
        setCoupon({ code, discountPercent: result.discountPercent, applicablePlans: result.applicablePlans || [] });
        localStorage.setItem("vl_ref", code);
        if (!silent) toast.success(`${result.discountPercent}% off applied`);
      } else { setCoupon(null); if (!silent) toast.error(result?.message || "This code is not valid."); }
    } catch { setCoupon(null); if (!silent) toast.error("We couldn’t check that code. Please try again."); }
    finally { setCheckingCoupon(false); }
  }, []);
  useEffect(() => {
    hydrate(); void load();
    let savedCoupon = "";
    try {
      const saved = JSON.parse(sessionStorage.getItem(CHOICES_KEY) || "null");
      if (saved && ["monthly", "quarterly", "yearly"].includes(saved.cycle)) setCycle(saved.cycle);
      if (typeof saved?.coupon === "string") savedCoupon = saved.coupon;
      if (saved?.selected && typeof saved.selected === "object") {
        const valid = Object.fromEntries(Object.entries(saved.selected).filter(([key, value]) => PLAN_ORDER.includes(key) && Array.isArray(value) && value.every(id => typeof id === "string")));
        setSelected(valid as Record<string, string[]>);
      }
    } catch { /* Ignore an outdated saved selection. */ }
    const ref = savedCoupon || localStorage.getItem("vl_ref");
    if (ref) void applyCoupon(ref, true);
  }, [hydrate, load, applyCoupon]);

  const ordered = useMemo(() => PLAN_ORDER.map(id => plans.find(p => p.id === id)).filter((p): p is Plan => Boolean(p)), [plans]);
  // The entrance-exam courses (NEET, JEE Main): one plan each, nothing to pick.
  const examPlans = useMemo(() => plans.filter(p => p.exam), [plans]);
  // Opened at an exam plan (/pricing#neet, from the exam's page): show it once the plans are in.
  useEffect(() => {
    if (loading || !window.location.hash) return;
    document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView({ block: "start" });
  }, [loading]);
  const priceOf = (plan: Plan) => (cycle === "monthly" ? plan.monthlyPrice : cycle === "quarterly" ? plan.quarterlyPrice : plan.yearlyPrice) || 0;
  const period = cycle === "yearly" ? "year" : cycle === "quarterly" ? "3 months" : "month";
  const allClassIds = classes.map(c => c.id);
  const saveChoices = () => { sessionStorage.setItem(CHOICES_KEY, JSON.stringify({ cycle, selected, coupon: coupon?.code || couponInput })); };
  const toggleClass = (planId: string, classId: string, max: number) => setSelected(prev => {
    const current = (prev[planId] || []).filter(id => allClassIds.includes(id));
    const next = current.includes(classId) ? current.filter(id => id !== classId) : [...current.slice(Math.max(0, current.length - max + 1)), classId];
    return { ...prev, [planId]: next };
  });
  const removeCoupon = () => { setCoupon(null); setCouponInput(""); localStorage.removeItem("vl_ref"); sessionStorage.setItem(CHOICES_KEY, JSON.stringify({ cycle, selected, coupon: "" })); };

  return <div className="learning-page learn-pricing-page">
    <header className="learn-page-header learn-pricing-header"><div><span className="learn-eyebrow"><span /> INVEST IN YOUR CURIOSITY</span><h1>A little more clarity.<br /><em>A lot more possibility.</em></h1><p>Choose the classes you need. Explore animated lessons, study resources, and a more visual way to learn.</p></div></header>
    <div className="learn-pricing-controls"><div className="learn-cycle-switch" aria-label="Billing period">{(["monthly", "quarterly", "yearly"] as BillingCycle[]).map(c => <button key={c} type="button" aria-pressed={cycle === c} onClick={() => setCycle(c)} className={cycle === c ? "is-active" : ""}>{c === "quarterly" ? "3 months" : c === "yearly" ? "Yearly" : "Monthly"}</button>)}</div><span className="learn-pricing-period"><ShieldCheck size={16} /> Secure payment with Razorpay</span></div>
    {loading ? <div className="learn-plan-grid" role="status" aria-label="Loading plans">{PLAN_ORDER.map(id => <div key={id} className="learn-plan-card learn-skeleton" />)}</div>
      : error ? <div className="learn-empty" role="alert"><BookOpen /><h3>Plans couldn’t load.</h3><p>Please check your connection and try again.</p><button onClick={() => void load()} className="learn-button">Try again <ArrowRight size={16} /></button></div>
      : ordered.length === 0 ? examPlans.length > 0 ? null : <div className="learn-empty"><BookOpen /><h3>New plans are on the way.</h3><p>You can still explore the free demos while we get things ready.</p><Link className="learn-button" href="/demo">Explore demos <ArrowRight size={16} /></Link></div>
      : <div className="learn-plan-grid">{ordered.map(plan => {
        const meta = PLAN_META[plan.id];
        const Icon = meta.icon;
        const max = plan.classSelection ?? meta.classes;
        const isFull = max === 0;
        const selection = isFull ? allClassIds : (selected[plan.id] || []).filter(id => allClassIds.includes(id)).slice(0, max);
        const price = priceOf(plan);
        const discountApplies = !!coupon && (coupon.applicablePlans.length === 0 || coupon.applicablePlans.includes(plan.id));
        const total = discountApplies ? Math.max(1, Math.round(price * (1 - coupon!.discountPercent / 100))) : price;
        const ready = price > 0 && classes.length > 0 && (isFull || selection.length === max);
        return <article key={plan.id} className={`learn-plan-card ${meta.popular ? "learn-plan-popular" : ""}`}>
          <div className="learn-plan-top"><span className="learn-resource-icon"><Icon size={24} strokeWidth={1.5} /></span>{meta.popular && <span className="learn-pill">A little more room</span>}</div>
          <h2>{plan.name}</h2><p className="learn-plan-tagline">{meta.tagline}</p>
          <PlanPrice price={price} total={total} discounted={discountApplies} period={period} />
          <div className="learn-plan-class-select"><div><strong>{isFull ? "Every class included" : `Choose ${max} class${max === 1 ? "" : "es"}`}</strong>{!isFull && <span>{selection.length}/{max} selected</span>}</div><div className="learn-class-choices">{classes.map(cls => <button key={cls.id} type="button" aria-label={`Class ${cls.name.replace(/class/i, "").trim()}`} aria-pressed={selection.includes(cls.id)} disabled={isFull} className={selection.includes(cls.id) ? "is-selected" : ""} onClick={() => toggleClass(plan.id, cls.id, max)}>{cls.name.replace(/class/i, "").trim()}</button>)}</div></div>
          <ul className="learn-plan-features">{[...(plan.features || []), ...(cycle === "yearly" ? ["PDF downloads of Notes, NCERT & PYQs"] : [])].map(feature => <li key={feature}><Check size={16} /><span>{feature}</span></li>)}</ul>
          <div className="learn-plan-action">{ready ? isAuthenticated ? <RazorpayButton plan={plan.id} amount={total} label={plan.name} classesAccess={selection} billingCycle={cycle} couponCode={discountApplies ? coupon?.code : undefined} downloadAddon={true} onSuccess={() => { sessionStorage.removeItem("vl_my_sub"); sessionStorage.removeItem(CHOICES_KEY); router.push("/dashboard"); }} buttonLabel="Start exploring →" className={`learn-button learn-plan-checkout ${meta.popular ? "learn-button-light" : ""}`} /> : <Link href="/auth/login?next=%2Fpricing" onClick={saveChoices} className={`learn-button ${meta.popular ? "learn-button-light" : ""}`}>Sign in to subscribe <ArrowUpRight size={16} /></Link> : <button className="learn-button" disabled>{price <= 0 ? "Not available for this period" : classes.length === 0 ? "Classes unavailable" : `Select ${max} class${max === 1 ? "" : "es"} to continue`}</button>}</div>
        </article>;
      })}</div>}
    {!loading && !error && examPlans.length > 0 && <section className="learn-exam-plans" aria-labelledby="exam-plans">
      <div className="learn-section-heading"><div><span className="learn-step">ENTRANCE EXAMS</span><h2 id="exam-plans">Preparing for {examPlans.map(p => p.examName || p.name).join(" or ")}?</h2></div></div>
      <div className="learn-plan-grid">{examPlans.map(plan => {
        const look = examLook(plan.exam || "");
        const examName = plan.examName || plan.name;
        const price = priceOf(plan);
        const discountApplies = !!coupon && (coupon.applicablePlans.length === 0 || coupon.applicablePlans.includes(plan.id));
        const total = discountApplies ? Math.max(1, Math.round(price * (1 - coupon!.discountPercent / 100))) : price;
        const here = `/pricing#${plan.exam}`;
        return <article key={plan.id} id={plan.exam || plan.id} className="learn-plan-card learn-exam-plan" style={{ ["--exam-accent" as string]: look.accent, ["--exam-soft" as string]: `${look.accent}1a`, ["--exam-line" as string]: `${look.accent}59` }}>
          <div className="learn-plan-top"><span className="learn-exam-mark" aria-hidden="true">{look.mark}</span><span className="learn-pill">Exam course</span></div>
          <h2>{plan.name}</h2><p className="learn-plan-tagline">Class 11 and 12, arranged by the {examName} syllabus.</p>
          <PlanPrice price={price} total={total} discounted={discountApplies} period={period} />
          <div className="learn-plan-class-select learn-exam-plan-scope"><div><strong>Class 11 + 12 included</strong><Link href={`/courses/exams/${plan.exam}`}>See the chapters <ArrowUpRight size={12} /></Link></div><p>Nothing to pick: the plan opens the whole {examName} course.</p></div>
          <ul className="learn-plan-features">{[...(plan.features || []), ...(cycle === "yearly" ? ["PDF downloads of Notes, NCERT & PYQs"] : [])].sort((a, b) => Number(isComingSoon(a)) - Number(isComingSoon(b))).map(feature => { const soon = isComingSoon(feature); return <li key={feature} className={soon ? "is-soon" : undefined}>{soon ? <Clock3 size={16} aria-hidden="true" /> : <Check size={16} />}<span>{feature}</span></li>; })}</ul>
          <div className="learn-plan-action">{price <= 0 ? <button className="learn-button" disabled>Not available for this period</button> : isAuthenticated ? <RazorpayButton plan={plan.id} amount={total} label={plan.name} billingCycle={cycle} couponCode={discountApplies ? coupon?.code : undefined} downloadAddon={true} onSuccess={() => { sessionStorage.removeItem("vl_my_sub"); sessionStorage.removeItem(CHOICES_KEY); router.push("/dashboard"); }} buttonLabel="Start preparing →" className="learn-button learn-plan-checkout" /> : <Link href={`/auth/login?next=${encodeURIComponent(here)}`} onClick={saveChoices} className="learn-button">Sign in to subscribe <ArrowUpRight size={16} /></Link>}</div>
        </article>;
      })}</div>
    </section>}
    <section className="learn-coupon-panel" aria-label="Coupon or referral code"><div><Tag size={21} /><div><h2>A little something extra?</h2><p>Apply your coupon or referral code.</p></div></div>{coupon ? <div className="learn-coupon-applied"><Check size={16} /><strong>{coupon.code}</strong><span>{coupon.discountPercent}% off eligible plans</span><button onClick={removeCoupon} aria-label="Remove coupon"><X size={17} /></button></div> : <form className="learn-coupon-form" onSubmit={e => { e.preventDefault(); if (isAuthenticated) void applyCoupon(couponInput); else { saveChoices(); router.push("/auth/login?next=%2Fpricing"); } }}><label className="sr-only" htmlFor="pricing-coupon">Coupon or referral code</label><input id="pricing-coupon" value={couponInput} onChange={e => setCouponInput(e.target.value)} placeholder="Enter your code or referral link" /><button className="learn-button" disabled={checkingCoupon || !couponInput.trim()}>{!isAuthenticated ? "Sign in to apply" : checkingCoupon ? "Checking…" : "Apply"}</button></form>}</section>
    {!isAuthenticated && <p className="learn-pricing-signup">New around here? <Link onClick={saveChoices} href="/auth/signup?next=%2Fpricing">Create a free account <ArrowUpRight size={14} /></Link> Your plan selections will be waiting.</p>}
    <div className="learn-pricing-footnote"><BookOpen size={19} /><p>Still finding your feet? <Link href="/demo">Try a free demo</Link> and discover how visual learning works for you.</p></div>
  </div>;
}

/** A feature still to come ("Mathematics coming soon"): listed last, with a clock instead of a tick. */
function isComingSoon(feature: string) {
  return /coming soon$/i.test(feature);
}

/** A plan's price for the billing period shown, struck through before the coupon; a period with no price isn't offered. */
function PlanPrice({ price, total, discounted, period }: { price: number; total: number; discounted: boolean; period: string }) {
  if (price <= 0) return <div className="learn-plan-price"><strong>—</strong><span>Not offered {period === "year" ? "yearly" : period === "month" ? "monthly" : `for ${period}`}</span></div>;
  return <div className="learn-plan-price">{discounted && <del>₹{price.toLocaleString("en-IN")}</del>}<strong>₹{total.toLocaleString("en-IN")}</strong><span>per {period}</span></div>;
}
