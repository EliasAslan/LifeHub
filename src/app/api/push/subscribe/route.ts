import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { getNotificationProvider } from "@/lib/notifications";
import { getRepo } from "@/lib/repo";

export async function GET() {
  const userId = await getCurrentUserId();
  const subscriptions = await getRepo().listPushSubscriptions(userId);
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null;

  return NextResponse.json({
    configured: getNotificationProvider().isConfigured(),
    publicKey,
    subscriptionCount: subscriptions.length,
  });
}

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  const body = (await request.json()) as {
    endpoint?: string;
    keys?: {
      p256dh?: string;
      auth?: string;
    };
  };

  const endpoint = body.endpoint?.trim();
  const p256dh = body.keys?.p256dh?.trim();
  const auth = body.keys?.auth?.trim();

  if (!endpoint || !p256dh || !auth) {
    return NextResponse.json(
      { error: "Valid push subscription endpoint and keys (p256dh, auth) are required." },
      { status: 400 }
    );
  }

  const saved = await getRepo().savePushSubscription(userId, {
    endpoint,
    p256dh,
    auth,
    userAgent: request.headers.get("user-agent"),
  });

  return NextResponse.json({ subscription: saved }, { status: 201 });
}

export async function DELETE(request: Request) {
  const userId = await getCurrentUserId();
  const body = (await request.json().catch(() => ({}))) as {
    endpoint?: string;
  };

  if (!body.endpoint?.trim()) {
    return NextResponse.json(
      { error: "endpoint is required." },
      { status: 400 }
    );
  }

  const deleted = await getRepo().deletePushSubscription(
    userId,
    body.endpoint.trim()
  );
  return NextResponse.json({ deleted });
}
