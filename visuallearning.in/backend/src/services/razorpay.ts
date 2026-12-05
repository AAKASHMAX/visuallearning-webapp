import Razorpay from "razorpay";
import crypto from "crypto";
import { config } from "../config";

let razorpay: Razorpay | null = null;

function getRazorpay(): Razorpay {
  if (!razorpay) {
    if (!config.razorpay.keyId || !config.razorpay.keySecret) {
      throw new Error("Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.");
    }
    razorpay = new Razorpay({
      key_id: config.razorpay.keyId,
      key_secret: config.razorpay.keySecret,
    });
  }
  return razorpay;
}

/** notes: what the order is for (plan, billing cycle, ...), kept by Razorpay with the order and read back when
 *  the payment is verified. At most 15 notes of up to 256 characters each. */
export async function createOrder(amount: number, currency = "INR", receipt: string, notes?: Record<string, string | number>) {
  return getRazorpay().orders.create({
    amount,
    currency,
    receipt,
    ...(notes ? { notes } : {}),
  });
}

export async function fetchOrder(orderId: string) {
  return getRazorpay().orders.fetch(orderId);
}

export function verifySignature(orderId: string, paymentId: string, signature: string): boolean {
  const body = orderId + "|" + paymentId;
  const expectedSignature = crypto
    .createHmac("sha256", config.razorpay.keySecret)
    .update(body)
    .digest("hex");
  return expectedSignature === signature;
}

export function verifyWebhookSignature(body: string, signature: string): boolean {
  const expectedSignature = crypto
    .createHmac("sha256", config.razorpay.webhookSecret)
    .update(body)
    .digest("hex");
  return expectedSignature === signature;
}
