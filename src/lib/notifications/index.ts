import type { PushSubscriptionRecord } from "@/lib/repo/types";

export interface NotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface NotificationDispatchResult {
  configured: boolean;
  attempted: number;
  delivered: number;
  failed: number;
  reason?: string;
}

export interface NotificationProvider {
  readonly name: string;
  isConfigured(): boolean;
  sendPush(
    subscriptions: PushSubscriptionRecord[],
    payload: NotificationPayload
  ): Promise<NotificationDispatchResult>;
}

interface WebPushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

interface WebPushModule {
  setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
  sendNotification(
    subscription: WebPushSubscriptionInput,
    payload: string,
    options?: { TTL?: number }
  ): Promise<unknown>;
}

async function loadWebPushModule(): Promise<WebPushModule | null> {
  try {
    const moduleName = "web-push";
    const loaded = (await import(/* webpackIgnore: true */ moduleName)) as {
      default?: WebPushModule;
    } & Partial<WebPushModule>;
    const candidate = loaded.default ?? loaded;
    if (
      typeof candidate.setVapidDetails === "function" &&
      typeof candidate.sendNotification === "function"
    ) {
      return candidate as WebPushModule;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * RFC 8291 Web Push provider backed by the `web-push` package when installed,
 * failing closed with a clear setup message otherwise so builds and local dev
 * stay dependency-safe.
 */
export class WebPushProvider implements NotificationProvider {
  readonly name = "web-push";

  isConfigured(): boolean {
    return Boolean(
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() &&
        process.env.VAPID_PRIVATE_KEY?.trim()
    );
  }

  async sendPush(
    subscriptions: PushSubscriptionRecord[],
    payload: NotificationPayload
  ): Promise<NotificationDispatchResult> {
    if (!this.isConfigured()) {
      return {
        configured: false,
        attempted: subscriptions.length,
        delivered: 0,
        failed: 0,
        reason:
          "VAPID keys (NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY) are not configured.",
      };
    }

    if (subscriptions.length === 0) {
      return {
        configured: true,
        attempted: 0,
        delivered: 0,
        failed: 0,
        reason: "No active push subscriptions.",
      };
    }

    const webPush = await loadWebPushModule();
    if (!webPush) {
      return {
        configured: false,
        attempted: subscriptions.length,
        delivered: 0,
        failed: 0,
        reason:
          "Install the 'web-push' package (npm install web-push) for RFC 8291 encrypted Android/Chrome Web Push delivery.",
      };
    }

    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.trim();
    const privateKey = process.env.VAPID_PRIVATE_KEY!.trim();
    const subject =
      process.env.VAPID_SUBJECT?.trim() || "mailto:lifehub@localhost";

    webPush.setVapidDetails(subject, publicKey, privateKey);

    let delivered = 0;
    let failed = 0;
    const body = JSON.stringify(payload);

    for (const sub of subscriptions) {
      try {
        await webPush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          body,
          { TTL: 1800 }
        );
        delivered += 1;
      } catch {
        failed += 1;
      }
    }

    return {
      configured: true,
      attempted: subscriptions.length,
      delivered,
      failed,
    };
  }
}

let cachedProvider: NotificationProvider | null = null;

export function getNotificationProvider(): NotificationProvider {
  if (!cachedProvider) {
    cachedProvider = new WebPushProvider();
  }
  return cachedProvider;
}
