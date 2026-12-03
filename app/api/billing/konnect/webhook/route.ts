import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getKonnectApiConfig } from "@/lib/konnect";

type KonnectPayment = {
  id?: unknown;
  orderId?: unknown;
  status?: unknown;
  token?: unknown;
  amountDue?: unknown;
  reachedAmount?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET(request: Request) {
  const paymentRef = new URL(request.url).searchParams.get("payment_ref");
  if (!paymentRef || paymentRef.length > 200) {
    return NextResponse.json(
      { error: "Invalid payment reference" },
      { status: 400 },
    );
  }

  const paymentRecord = await prisma.subscriptionPayment.findUnique({
    where: { paymentRef },
  });

  if (!paymentRecord) {
    return NextResponse.json(
      { error: "Payment not found" },
      { status: 404 },
    );
  }

  if (paymentRecord.status === "paid") {
    return NextResponse.json({ success: true });
  }

  const config = getKonnectApiConfig();
  if (!config) {
    console.error("Konnect webhook received without API configuration");
    return NextResponse.json(
      { error: "Payment verification is unavailable" },
      { status: 503 },
    );
  }

  try {
    const response = await fetch(
      `${config.apiBaseUrl}/payments/${encodeURIComponent(paymentRef)}`,
      {
        headers: { "x-api-key": config.apiKey },
        cache: "no-store",
      },
    );

    const responseData: unknown = await response.json();
    if (!response.ok || !isRecord(responseData) || !isRecord(responseData.payment)) {
      throw new Error(`Konnect payment verification failed (${response.status})`);
    }

    const payment = responseData.payment as KonnectPayment;
    if (
      payment.id !== paymentRef ||
      payment.orderId !== paymentRecord.id ||
      payment.token !== "TND" ||
      payment.amountDue !== paymentRecord.amount
    ) {
      console.error("Konnect payment details did not match subscription request", {
        paymentRef,
        orderId: payment.orderId,
      });
      return NextResponse.json(
        { error: "Payment details did not match" },
        { status: 400 },
      );
    }

    if (payment.status !== "completed") {
      return NextResponse.json({ success: true, pending: true });
    }

    if (
      typeof payment.reachedAmount !== "number" ||
      payment.reachedAmount < paymentRecord.amount
    ) {
      return NextResponse.json(
        { error: "Payment amount is incomplete" },
        { status: 400 },
      );
    }

    await prisma.$transaction(async (tx) => {
      const updatedPayment = await tx.subscriptionPayment.updateMany({
        where: {
          id: paymentRecord.id,
          status: "pending",
        },
        data: {
          status: "paid",
          paidAt: new Date(),
        },
      });

      if (updatedPayment.count === 0) {
        return;
      }

      const user = await tx.user.findUnique({
        where: { id: paymentRecord.userId },
      });
      if (!user) {
        throw new Error("Subscription user no longer exists");
      }

      const now = new Date();
      const renewalStart =
        user.plan === "pro" &&
        user.planExpiresAt &&
        user.planExpiresAt > now
          ? user.planExpiresAt
          : now;
      const planExpiresAt = new Date(renewalStart);
      planExpiresAt.setDate(planExpiresAt.getDate() + paymentRecord.periodDays);

      await tx.user.update({
        where: { id: user.id },
        data: {
          plan: "pro",
          planExpiresAt,
        },
      });
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Konnect subscription webhook failed:", error);
    return NextResponse.json(
      { error: "Payment verification failed" },
      { status: 502 },
    );
  }
}
