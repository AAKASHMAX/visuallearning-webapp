import { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { config } from "../config";
import { createOrder, fetchOrder, verifySignature } from "../services/razorpay";
import { getTrialConfig } from "../services/trial.service";
import { recordAffiliateCommission } from "../services/affiliate.service";
import { PLAN_KEYS, examOfPlan, examPlanAccess, examPlanFeatures, isPlanKey, loadPlans } from "../services/plans.service";
import { EXAMS } from "../data/exam-syllabus";
import { success, error } from "../utils/apiResponse";
import { cacheGet, cacheSet, cacheInvalidate } from "../utils/cache";

export const createOrderSchema = z.object({
  plan: z.string().min(1),
  classesAccess: z.array(z.string()).optional(),
  subjectsAccess: z.array(z.string()).optional(),
  couponCode: z.string().optional(),
  billingCycle: z.enum(["monthly", "quarterly", "yearly"]).default("yearly"),
  downloadAddon: z.boolean().optional(),
});

export const verifyPaymentSchema = z.object({
  razorpay_order_id: z.string(),
  razorpay_payment_id: z.string(),
  razorpay_signature: z.string(),
  plan: z.string().min(1),
  classesAccess: z.array(z.string()).optional(),
  subjectsAccess: z.array(z.string()).optional(),
  couponCode: z.string().optional(),
  billingCycle: z.enum(["monthly", "quarterly", "yearly"]).default("yearly"),
  downloadAddon: z.boolean().optional(),
});

// The plans and their default prices are in services/plans.service.ts (editable from the admin Subscription
// Plans page): the class plans (the user picks `classSelection` classes, Single = 1, Dual = 2, or gets them
// all, Full = 0) and the exam plans (NEET, JEE Main: one exam course, no classes to pick).

function normalizeSubjectKeys(items: string[] = []) {
  const allowed = ["physics", "chemistry", "biology"];
  return Array.from(new Set(items.map((item) => item.toLowerCase()).filter((item) => allowed.includes(item))));
}

async function resolveProfessionalSubjectAccess(subjectKeys: string[]) {
  const keys = normalizeSubjectKeys(subjectKeys);
  if (keys.length === 0) return { subjectIds: [], classIds: [] };

  const subjects = await prisma.subject.findMany({
    where: {
      OR: keys.map((key) => ({ name: { contains: key, mode: "insensitive" } })),
      enabled: true,
    },
    select: { id: true, classId: true },
  });

  return {
    subjectIds: subjects.map((subject) => subject.id),
    classIds: Array.from(new Set(subjects.map((subject) => subject.classId))),
  };
}

// Helper: get plan config from settings DB, fallback to hardcoded config
async function getPlanConfig(planKey: string, billingCycle: "monthly" | "quarterly" | "yearly" = "yearly"): Promise<{ amount: number; duration: number; label: string; classSelection: number; unitType: "fixed" | "class" | "subject" }> {
  // Free trial: full content access for a short window, no document downloads.
  // Price/duration/label are admin-controlled (Settings -> Trial Plan).
  if (planKey === "TRIAL") {
    const t = await getTrialConfig();
    return { amount: 0, duration: t.durationDays, label: t.label, classSelection: 0, unitType: "fixed" };
  }
  // Pick the value for the requested billing cycle (quarterly falls back to ~3x monthly / 90 days).
  const pick = (m: number, q: number | undefined, y: number) => (billingCycle === "monthly" ? m : billingCycle === "quarterly" ? (q ?? m * 3) : y);
  // 1. A legacy Course with this planKey sets the price (never for the plans in plans.service.ts)
  const course = isPlanKey(planKey) ? null : await prisma.course.findFirst({ where: { planKey } });

  // 2. Get metadata from plans_config setting
  const plans = await loadPlans();
  const configFromSetting = Object.prototype.hasOwnProperty.call(plans, planKey) ? plans[planKey] : undefined;

  if (course) {
    // If course price exists, calculate monthly arbitrarily (price/10) if monthly is requested
    const basePrice = (course as any).price || 0;
    const amount = pick(Math.round(basePrice * 100 / 10), Math.round(basePrice * 100 / 4), basePrice * 100);
    return {
      amount,
      duration: pick(configFromSetting?.durationMonthly || 30, configFromSetting?.durationQuarterly || 90, configFromSetting?.durationYearly || 365),
      label: course.name,
      classSelection: configFromSetting?.classSelection || 0,
      unitType: configFromSetting?.unitType || "fixed",
    };
  }

  // 3. Fallback to settings DB if no course record linked
  if (configFromSetting) {
    return {
      amount: pick(configFromSetting.monthlyAmount, configFromSetting.quarterlyAmount, configFromSetting.yearlyAmount),
      duration: pick(configFromSetting.durationMonthly, configFromSetting.durationQuarterly || 90, configFromSetting.durationYearly),
      label: configFromSetting.label,
      classSelection: configFromSetting.classSelection || 0,
      unitType: configFromSetting.unitType || "fixed",
    };
  }
  
  // 4. Last fallback to hardcoded config
  const fallback = (config.plans as any)[planKey];
  return {
    amount: pick(fallback?.monthlyAmount || 0, fallback?.quarterlyAmount, fallback?.yearlyAmount || 0),
    duration: pick(fallback?.durationMonthly || 30, fallback?.durationQuarterly || 90, fallback?.durationYearly || 365),
    label: fallback?.label || planKey,
    classSelection: 0,
    unitType: "fixed",
  };
}

// Helper: get upgrade discount config
async function getUpgradeDiscount(): Promise<number> {
  const setting = await prisma.setting.findUnique({ where: { key: "subscription_settings" } });
  if (setting) {
    const config = JSON.parse(setting.value);
    return config.upgradeDiscountPercent || 0;
  }
  return 0;
}

// Helper: validate and get coupon, optionally checking plan restriction
async function validateCoupon(code: string, planKey?: string): Promise<{ valid: boolean; discountPercent: number; message: string; applicablePlans: string[] }> {
  const coupon = await prisma.coupon.findUnique({ where: { code: code.toUpperCase() } });
  if (!coupon) return { valid: false, discountPercent: 0, message: "Invalid coupon code", applicablePlans: [] };
  if (!coupon.active) return { valid: false, discountPercent: 0, message: "This coupon is no longer active", applicablePlans: [] };
  const now = new Date();
  if (now < coupon.validFrom) return { valid: false, discountPercent: 0, message: "This coupon is not yet valid", applicablePlans: [] };
  if (now > coupon.validUntil) return { valid: false, discountPercent: 0, message: "This coupon has expired", applicablePlans: [] };
  if (coupon.maxUses > 0 && coupon.usedCount >= coupon.maxUses) return { valid: false, discountPercent: 0, message: "This coupon has reached its usage limit", applicablePlans: [] };
  const plans = (coupon.applicablePlans as string[]) || [];
  if (planKey && plans.length > 0 && !plans.includes(planKey)) {
    return { valid: false, discountPercent: 0, message: "This coupon is not valid for the selected plan", applicablePlans: plans };
  }
  return { valid: true, discountPercent: coupon.discountPercent, message: "Coupon applied", applicablePlans: plans };
}

export async function getPlans(req: Request, res: Response) {
  const cached = cacheGet("plans");
  if (cached) return success(res, cached);

  const classes = await prisma.class.findMany({ orderBy: { order: "asc" }, select: { id: true, name: true } });

  // The plans on sale: the known plans the admin has switched on (saved settings over the defaults).
  const plansConfig = await loadPlans();

  const featureMap: Record<string, string[]> = {
    SINGLE_CLASS: ["Access any 1 class (9–12)", "3D animated videos", "Notes & NCERT solutions", "PYQs / Important questions", "Quizzes", "Mobile & desktop access"],
    DUAL_CLASS:   ["Access any 2 classes (9–12)", "3D animated videos", "Notes & NCERT solutions", "PYQs / Important questions", "Quizzes", "Mobile & desktop access"],
    FULL_ACCESS:  ["All 4 classes (9, 10, 11, 12)", "3D animated videos", "Notes & NCERT solutions", "PYQs / Important questions", "Quizzes", "Priority support"],
  };

  const plans = PLAN_KEYS
    .map((key) => [key, plansConfig[key]] as [string, any])
    .filter(([_, v]) => v?.enabled)
    .map(([key, v]) => {
      const exam = examOfPlan(key);
      return {
        id: key,
        name: v.label,
        monthlyPrice: (v.monthlyAmount !== undefined ? v.monthlyAmount : (v.amount || 0) / 10) / 100,
        quarterlyPrice: (v.quarterlyAmount !== undefined ? v.quarterlyAmount : (v.monthlyAmount || 0) * 3) / 100,
        yearlyPrice: (v.yearlyAmount !== undefined ? v.yearlyAmount : (v.amount || 0)) / 100,
        durationMonthly: v.durationMonthly || 30,
        durationQuarterly: v.durationQuarterly || 90,
        durationYearly: v.durationYearly || 365,
        features: exam ? examPlanFeatures(key) : featureMap[key] || [],
        classSelection: v.classSelection || 0,
        unitType: v.unitType || "fixed",
        audience: v.audience || null,
        popular: key === "DUAL_CLASS",
        // Exam plans: the exam course they unlock (its /courses/exams/<slug> page).
        exam: exam || null,
        examName: exam ? EXAMS.find((x) => x.slug === exam)?.name || null : null,
      };
    });

  const upgradeDiscountPercent = await getUpgradeDiscount();

  const result = { plans, classes, upgradeDiscountPercent };
  cacheSet("plans", result, 60); // 1 min cache (reduced for live updates)
  return success(res, result);
}

// Validate coupon endpoint
export async function validateCouponCode(req: Request, res: Response) {
  try {
    const { code, plan } = req.query;
    if (!code || typeof code !== "string") return error(res, "Coupon code is required", 400);
    const planKey = typeof plan === "string" ? plan : undefined;
    const result = await validateCoupon(code, planKey);
    return success(res, result);
  } catch (e) {
    console.error("Validate coupon error:", e);
    return error(res, "Failed to validate coupon");
  }
}

type BillingCycle = "monthly" | "quarterly" | "yearly";

interface OrderRequest {
  plan: string;
  billingCycle: BillingCycle;
  classesAccess?: string[];
  subjectsAccess?: string[];
  couponCode?: string;
}

/** What an order buys, as the server priced it. It is kept with the Razorpay order (its notes) and read back
 *  when the payment is verified. */
interface OrderTerms {
  plan: string;
  billingCycle: BillingCycle;
  /** The classes picked (plans with classes to pick), else empty. */
  classes: string[];
  /** The subject keys picked (plans priced per subject), else empty. */
  subjects: string[];
  coupon: string | null;
  /** In paise: the price before the coupon, the coupon's discount, and what is charged. */
  originalAmount: number;
  couponDiscount: number;
  amount: number;
}

/**
 * Price an order: the plan's price for the billing cycle (times the classes or subjects picked, for a plan
 * priced per class or subject), less the coupon. Only a plan on sale can be priced: a known plan, switched on,
 * with a price for that billing cycle. Returns the reason when it can't be bought as asked.
 */
async function priceOrder(request: OrderRequest): Promise<OrderTerms | { error: string }> {
  const { plan, billingCycle } = request;
  const plans = await loadPlans();
  if (!isPlanKey(plan) || !plans[plan]?.enabled) return { error: "This plan is not available" };
  const planConfig = await getPlanConfig(plan, billingCycle);

  let amount = planConfig.amount;
  let classes: string[] = [];
  let subjects: string[] = [];
  const exam = await examPlanAccess(plan);
  if (exam) {
    if (exam.subjectIds.length === 0) return { error: "This course is not available yet" };
  } else if (planConfig.unitType === "subject") {
    subjects = normalizeSubjectKeys(request.subjectsAccess || []);
    if (subjects.length === 0) return { error: "Select at least one subject" };
    amount = planConfig.amount * subjects.length;
  } else if (planConfig.unitType === "class" || planConfig.classSelection > 0) {
    classes = Array.from(new Set(request.classesAccess || []));
    if (planConfig.unitType === "class" && classes.length === 0) return { error: "Select at least one class" };
    if (planConfig.unitType !== "class" && classes.length !== planConfig.classSelection) {
      return { error: `This plan requires exactly ${planConfig.classSelection} class(es)` };
    }
    const validClassCount = await prisma.class.count({ where: { id: { in: classes } } });
    if (validClassCount !== classes.length) return { error: "Invalid class selection" };
    if (planConfig.unitType === "class") amount = planConfig.amount * classes.length;
  }
  // A billing cycle with no price set is not on sale.
  if (!(amount > 0)) return { error: "This plan is not available for this billing period" };

  const originalAmount = amount;
  let couponDiscount = 0;
  let coupon: string | null = null;
  if (request.couponCode) {
    const couponResult = await validateCoupon(request.couponCode, plan);
    if (!couponResult.valid) return { error: couponResult.message };
    coupon = request.couponCode.toUpperCase();
    couponDiscount = Math.round(amount * couponResult.discountPercent / 100);
    amount -= couponDiscount;
  }
  // Razorpay's minimum is 100 paise (Rs 1).
  if (amount < 100) amount = 100;
  return { plan, billingCycle, classes, subjects, coupon, originalAmount, couponDiscount, amount };
}

/** The order's terms as Razorpay notes (at most 15, each up to 256 characters). */
function orderNotes(userId: string, terms: OrderTerms): Record<string, string | number> {
  return {
    user: userId,
    plan: terms.plan,
    cycle: terms.billingCycle,
    classes: terms.classes.join(","),
    subjects: terms.subjects.join(","),
    coupon: terms.coupon || "",
    original: terms.originalAmount,
    discount: terms.couponDiscount,
  };
}

/** The terms kept in an order's notes; null for an order made before orders kept them. */
function termsFromNotes(notes: Record<string, string | number> | undefined, amount: number): OrderTerms | null {
  if (!notes?.plan) return null;
  const list = (value: unknown) => String(value || "").split(",").filter(Boolean);
  const cycle = String(notes.cycle);
  return {
    plan: String(notes.plan),
    billingCycle: cycle === "monthly" || cycle === "quarterly" ? cycle : "yearly",
    classes: list(notes.classes),
    subjects: list(notes.subjects),
    coupon: notes.coupon ? String(notes.coupon) : null,
    originalAmount: Number(notes.original) || amount,
    couponDiscount: Number(notes.discount) || 0,
    amount,
  };
}

export async function createSubscriptionOrder(req: Request, res: Response) {
  try {
    const { plan, classesAccess, subjectsAccess, couponCode, billingCycle = "yearly" } = req.body;

    // The trial is free and never goes through Razorpay — see startTrial().
    if (plan === "TRIAL") return error(res, "The free trial does not require payment", 400);

    // No upgrade discount (every user starts on a free trial, so an active subscription is no upgrade signal)
    // and no paid add-on (PDF downloads come with yearly plans).
    const terms = await priceOrder({ plan, billingCycle, classesAccess, subjectsAccess, couponCode });
    if ("error" in terms) return error(res, terms.error, 400);

    const receipt = `vl_${req.user!.id.slice(-8)}_${Date.now()}`;
    // The order keeps what it buys, so verifyPayment grants exactly that.
    const order = await createOrder(terms.amount, "INR", receipt, orderNotes(req.user!.id, terms));

    return success(res, {
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      plan,
      classesAccess,
      subjectsAccess,
      couponCode,
      billingCycle,
      originalAmount: terms.originalAmount,
      upgradeDiscount: 0,
      couponDiscount: terms.couponDiscount,
      downloadAddon: billingCycle === "yearly", // PDF downloads come with yearly plans only
      addOnAmount: 0,
      isUpgrade: false,
    });
  } catch (e: any) {
    console.error("Create order error:", e);
    const detail = e?.error?.description || e?.message || "Unknown error";
    return error(res, `Failed to create payment order: ${detail}`);
  }
}

export async function verifyPayment(req: Request, res: Response) {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
    const userId = req.user!.id;

    const isValid = verifySignature(razorpay_order_id, razorpay_payment_id, razorpay_signature);
    if (!isValid) return error(res, "Payment verification failed", 400);

    // One payment, one subscription: verifying it again returns the subscription it already made.
    const existing = await prisma.subscription.findFirst({ where: { razorpayOrderId: razorpay_order_id } });
    if (existing) {
      if (existing.userId !== userId) return error(res, "Payment verification failed", 400);
      return success(res, existing, "Payment verified and subscription activated");
    }

    // What was bought comes from the order this server priced, never from the request, so a payment for one
    // plan can't be claimed as another.
    const order = await fetchOrder(razorpay_order_id);
    const paid = Number(order.amount);
    let terms = termsFromNotes(order.notes as Record<string, string | number> | undefined, paid);
    if (terms) {
      if (String(order.notes?.user || "") !== userId) return error(res, "Payment verification failed", 400);
    } else {
      // An order made before orders kept their terms: the plan in the request must cost what was paid.
      const { plan, classesAccess, subjectsAccess, couponCode, billingCycle = "yearly" } = req.body;
      const priced = plan === "TRIAL" ? null : await priceOrder({ plan, billingCycle, classesAccess, subjectsAccess, couponCode });
      if (!priced || "error" in priced || priced.amount !== paid) {
        console.error(`Verify payment: order ${razorpay_order_id} (${paid} paise) does not match plan ${plan} (${billingCycle})`);
        return error(res, "This payment does not match the plan. Please contact support.", 400);
      }
      terms = priced;
    }

    const { plan, billingCycle } = terms;
    const planConfig = await getPlanConfig(plan, billingCycle);
    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + planConfig.duration);

    // Count the coupon's use (updateMany: no error if the coupon was deleted since the order).
    if (terms.coupon) {
      await prisma.coupon.updateMany({ where: { code: terms.coupon }, data: { usedCount: { increment: 1 } } });
    }

    let resolvedSubjectsAccess: string[] = [];
    let resolvedClassesAccess: string[] = [];
    const exam = await examPlanAccess(plan);
    if (exam) {
      // Kept for the record: access is checked against the exam's subjects as they are then (checkClassAccess).
      resolvedSubjectsAccess = exam.subjectIds;
      resolvedClassesAccess = exam.classIds;
    } else if (planConfig.unitType === "subject") {
      const resolved = await resolveProfessionalSubjectAccess(terms.subjects);
      resolvedSubjectsAccess = resolved.subjectIds;
      resolvedClassesAccess = resolved.classIds;
    } else if (planConfig.unitType === "class" || planConfig.classSelection > 0) {
      resolvedClassesAccess = terms.classes;
    } else {
      const allClasses = await prisma.class.findMany({ select: { id: true } });
      resolvedClassesAccess = allClasses.map((c) => c.id);
    }

    // Older subscriptions stay active: a user can have several plans at once (e.g. Class 9 and NEET).

    // Link subscription to course if plan has a matching course
    let courseId: string | null = null;
    if (!exam) {
      const course = await prisma.course.findUnique({ where: { planKey: plan } });
      if (course) courseId = course.id;
    }

    const subscription = await prisma.subscription.create({
      data: {
        userId,
        plan,
        courseId,
        classesAccess: resolvedClassesAccess,
        subjectsAccess: resolvedSubjectsAccess,
        expiryDate,
        paymentId: razorpay_payment_id,
        razorpayOrderId: razorpay_order_id,
        razorpaySignature: razorpay_signature,
        status: "ACTIVE",
        amount: terms.amount,
        couponCode: terms.coupon,
        discountAmount: terms.couponDiscount,
        // PDF downloads come with yearly plans only (the app reads this flag).
        downloadAddon: billingCycle === "yearly",
      },
    });

    // The new plan's chapters open straight away (access checks are cached for a minute).
    cacheInvalidate(`access:${userId}:`);

    // Credit the affiliate if this sale used their referral code.
    await recordAffiliateCommission(subscription);

    return success(res, subscription, "Payment verified and subscription activated");
  } catch (e) {
    console.error("Verify payment error:", e);
    return error(res, "Payment verification failed");
  }
}

// GET /subscription/trial-status — can this user still claim the free trial?
// Eligible only if they've never had a trial AND have no active subscription.
// One trial per account, ever — including expired ones.
export async function getTrialStatus(req: Request, res: Response) {
  try {
    const trial = await getTrialConfig();
    const [usedTrial, activeSub] = await Promise.all([
      prisma.subscription.findFirst({ where: { userId: req.user!.id, plan: "TRIAL" }, select: { id: true } }),
      prisma.subscription.findFirst({
        where: { userId: req.user!.id, status: "ACTIVE", expiryDate: { gt: new Date() } },
        select: { id: true },
      }),
    ]);
    return success(res, {
      enabled: trial.enabled,
      used: !!usedTrial,
      hasActive: !!activeSub,
      eligible: trial.enabled && !usedTrial && !activeSub,
      durationDays: trial.durationDays,
    });
  } catch (e) {
    console.error("Trial status error:", e);
    return error(res, "Failed to check trial status");
  }
}

// POST /subscription/start-trial — activate the free trial. No payment gateway
// involved: one click, one per account, all classes, no document downloads.
export async function startTrial(req: Request, res: Response) {
  try {
    const trial = await getTrialConfig();
    if (!trial.enabled) return error(res, "The free trial is not available right now", 400);

    const existing = await prisma.subscription.findFirst({
      where: { userId: req.user!.id, OR: [{ plan: "TRIAL" }, { status: "ACTIVE", expiryDate: { gt: new Date() } }] },
    });
    if (existing) {
      return error(
        res,
        existing.plan === "TRIAL"
          ? "You have already used your free trial."
          : "You already have an active subscription.",
        400
      );
    }

    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + trial.durationDays);

    const allClasses = await prisma.class.findMany({ select: { id: true } });

    const subscription = await prisma.subscription.create({
      data: {
        userId: req.user!.id,
        plan: "TRIAL",
        classesAccess: allClasses.map((c) => c.id),
        expiryDate,
        status: "ACTIVE",
        amount: 0,
        discountAmount: 0,
        downloadAddon: false, // trials never include document downloads
      },
    });

    return success(res, subscription, `Your ${trial.durationDays}-day free trial is active`);
  } catch (e) {
    console.error("Start trial error:", e);
    return error(res, "Could not start your free trial");
  }
}

export async function getMySubscription(req: Request, res: Response) {
  try {
    const subscriptions = await prisma.subscription.findMany({
      where: { userId: req.user!.id, status: "ACTIVE", expiryDate: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      include: { course: { select: { id: true, name: true, slug: true, accentColor: true, icon: true, planKey: true } } },
    });

    return success(res, subscriptions);
  } catch (e) {
    console.error("Get subscription error:", e);
    return error(res, "Failed to fetch subscription");
  }
}
