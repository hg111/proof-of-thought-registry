// src/app/api/webhooks/stripe/route.ts
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { stripeConfig } from "@/lib/config";
import { dbGetByStripeSession, dbMarkPaidBySession } from "@/lib/db";
import { issueSubmission } from "@/lib/issue";
import type { RecordClass } from "@/lib/records";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const body = await req.text();
  const sig = req.headers.get("stripe-signature");

  if (!sig) {
    return NextResponse.json({ error: "Missing Stripe signature." }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(
      body,
      sig,
      stripeConfig.webhookSecret
    );
  } catch {
    return NextResponse.json({ error: "Webhook signature verification failed." }, { status: 400 });
  }

  if (event.type !== "checkout.session.completed") {
    return NextResponse.json({ received: true });
  }

  const session = event.data.object as Stripe.Checkout.Session;
  const stripeSessionId = session.id as string;
  const paymentIntent = String(session.payment_intent ?? "");

  const sub = dbGetByStripeSession(stripeSessionId);
  if (!sub) return NextResponse.json({ ok: true });

  const incomingRecordClass = (session.metadata?.recordClass as RecordClass) ?? sub.record_class;

  // Mark paid + persist record_class
  dbMarkPaidBySession(stripeSessionId, paymentIntent, incomingRecordClass);

  // Shared issuance pipeline (idempotent)
  await issueSubmission(sub.id, incomingRecordClass);

  return NextResponse.json({ received: true });
}
