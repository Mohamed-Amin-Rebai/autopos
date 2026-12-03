import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getOrCreateUser } from "@/lib/getOrCreateUser";
import { getEffectivePlan, STARTER_LIMITS } from "@/lib/plans";
import { isValidObjectId } from "@/lib/isValidObjectId";

export async function POST(req: Request) {
  try {
    const user = await getOrCreateUser();

    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await req.json();

    const {
      posId,
      requestedCashiers,
      cashierConfigs,
    } = body;

    if (!posId) {
      return NextResponse.json(
        { error: "posId is required" },
        { status: 400 }
      );
    }

    if (
      typeof requestedCashiers !== "number" ||
      !Number.isInteger(requestedCashiers) ||
      requestedCashiers < 1
    ) {
      return NextResponse.json(
        { error: "Invalid cashier count" },
        { status: 400 }
      );
    }

    if (typeof posId !== "string" || !isValidObjectId(posId)) {
      return NextResponse.json(
        { error: "Invalid POS ID" },
        { status: 400 }
      );
    }

    if (!cashierConfigs || !Array.isArray(cashierConfigs) || cashierConfigs.length !== requestedCashiers) {
      return NextResponse.json(
        { error: "Invalid cashier configuration" },
        { status: 400 }
      );
    }

    const pos = await prisma.pOS.findUnique({
      where: {
        id: posId,
      },
    });

    if (!pos) {
      return NextResponse.json(
        { error: "POS not found" },
        { status: 404 }
      );
    }

    // owner can only request for his own POS
    if (pos.userId !== user.id) {
      return NextResponse.json(
        { error: "Forbidden" },
        { status: 403 }
      );
    }

    if (getEffectivePlan(user) === "starter") {
      const [posCount, userPosIds] = await Promise.all([
        prisma.pOS.count({ where: { userId: user.id } }),
        prisma.pOS.findMany({
          where: { userId: user.id },
          select: { id: true },
        }),
      ]);

      if (posCount > STARTER_LIMITS.pos) {
        return NextResponse.json(
          {
            error: "Starter plan allows cashiers for one POS only. Upgrade to Pro to manage more POS systems.",
            code: "PLAN_LIMIT_REACHED",
          },
          { status: 403 },
        );
      }

      const posIds = userPosIds.map((userPos) => userPos.id);
      const [existingCashierCount, pendingRequests] = await Promise.all([
        prisma.cashier.count({ where: { posId: { in: posIds } } }),
        prisma.cashierRequest.findMany({
          where: { ownerId: user.id, status: "pending" },
          select: { requestedCashiers: true },
        }),
      ]);
      const reservedCashiers = pendingRequests.reduce(
        (total, request) => total + request.requestedCashiers,
        0,
      );

      if (
        existingCashierCount + reservedCashiers + requestedCashiers >
        STARTER_LIMITS.cashiers
      ) {
        return NextResponse.json(
          {
            error: `Starter plan allows up to ${STARTER_LIMITS.cashiers} cashiers, including pending requests. Upgrade to Pro for unlimited cashiers.`,
            code: "PLAN_LIMIT_REACHED",
          },
          { status: 403 },
        );
      }
    }

    const request = await prisma.cashierRequest.create({
      data: {
        ownerId: user.id,
        posId,
        requestedCashiers,
        cashierConfigs,
      },
    });

    return NextResponse.json({
      success: true,
      requestId: request.id,
    });

  } catch (err) {
    console.error("Cashier request error:", err);

    return NextResponse.json(
      { error: "Failed to create request" },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    const user = await getOrCreateUser();

    if (!user || user.role !== "admin") {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 403 }
      );
    }

    const requests = await prisma.cashierRequest.findMany({
      where: {
        status: "pending",
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return NextResponse.json({
      success: true,
      requests,
    });

  } catch (err) {
    console.error("Fetch requests error:", err);

    return NextResponse.json(
      { error: "Failed to fetch requests" },
      { status: 500 }
    );
  }
}