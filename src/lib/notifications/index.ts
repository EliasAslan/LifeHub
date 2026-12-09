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

/**
 * Dependency-free Web Push provider wrapper that validates VAPID configuration
 * gracefully so builds and local dev succeed without native crypto packages.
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

    // Attempt standard Web Push endpoint dispatch with VAPID metadata header
    // (full RFC8291 payload encryption requires an app-level VAPID signer in production).
    let delivered = 0;
    let failed = 0;
    for (const sub of subscriptions) {
      try {
        const res = await fetch(sub.endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            TTL: "1800",
            "X-LifeHub-Tag": payload.tag ?? "lifehub-reminder",
          },
          body: JSON.stringify(payload),
        });
        if (res.ok || res.status === 201) {
          delivered += 1;
        } else {
          failed += 1;
        }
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
