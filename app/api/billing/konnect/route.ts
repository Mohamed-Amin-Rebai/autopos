import { NextResponse } from "next/server";
import { getOrCreateUser } from "@/lib/getOrCreateUser";
import { prisma } from "@/lib/prisma";
import { getKonnectCheckoutConfig } from "@/lib/konnect";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST() {
  try {
    const user = await getOrCreateUser();

    if (!user) {
      return NextResponse.json(
        { error: "Sign in to subscribe to Pro." },
        { status: 401 },
      );
    }

    const config = getKonnectCheckoutConfig();
    if (!config) {
      return NextResponse.json(
        { error: "Pro checkout is not configured yet." },
        { status: 503 },
      );
    }

    const subscriptionPayment = await prisma.subscriptionPayment.create({
      data: {
        userId: user.id,
        receiverWalletId: config.receiverWalletId,
      },
    });

    try {
      const response = await fetch(
        `${config.apiBaseUrl}/payments/init-payment`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": config.apiKey,
          },
          body: JSON.stringify({
            receiverWalletId: config.receiverWalletId,
            token: "TND",
            amount: subscriptionPayment.amount,
            type: "immediate",
            description: "AutoPOS Pro - 30-day subscription",
            acceptedPaymentMethods: ["bank_card", "e-DINAR"],
            lifespan: 30,
            checkoutForm: true,
            addPaymentFeesToAmount: false,
            email: user.email,
            orderId: subscriptionPayment.id,
            webhook: `${config.appUrl}/api/billing/konnect/webhook`,
            successUrl: `${config.appUrl}/pricing?payment=complete`,
            failUrl: `${config.appUrl}/pricing?payment=failed`,
            silentWebhook: true,
          }),
        },
      );

      const responseData: unknown = await response.json();
      if (!response.ok || !isRecord(responseData)) {
        throw new Error(`Konnect payment initiation failed (${response.status})`);
      }

      const { payUrl, paymentRef } = responseData;
      if (
        typeof payUrl !== "string" ||
        typeof paymentRef !== "string" ||
        paymentRef.length === 0 ||
        paymentRef.length > 200
      ) {
        throw new Error("Konnect returned an invalid checkout response");
      }

      const checkoutUrl = new URL(payUrl);
      if (
        checkoutUrl.protocol !== "https:" ||
        checkoutUrl.username ||
        checkoutUrl.password ||
        !(
          checkoutUrl.hostname === "konnect.network" ||
          checkoutUrl.hostname.endsWith(".konnect.network")
        )
      ) {
        throw new Error("Konnect returned an untrusted checkout URL");
      }

      await prisma.subscriptionPayment.update({
        where: { id: subscriptionPayment.id },
        data: { paymentRef },
      });

      return NextResponse.json({ payUrl: checkoutUrl.toString() });
    } catch (error) {
      await prisma.subscriptionPayment.update({
        where: { id: subscriptionPayment.id },
        data: { status: "failed" },
      });
      throw error;
    }
  } catch (error) {
    console.error("Pro checkout initialization failed:", error);
    return NextResponse.json(
      { error: "Could not start Pro checkout. Please try again later." },
      { status: 502 },
    );
  }
}
