import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  consumeScopedRateLimit,
  getClientIpFromRequest,
  hashClientIp,
} from "@/lib/ai/rate-limit";
import { validatePublicWebhookUrl } from "@/lib/utils/security";

const DispatchSchema = z.object({
  webhookUrl: z.string().optional(),
  event: z.object({
    id: z.string(),
    channel: z.string(),
    recipient: z.string(),
    subject: z.string(),
    bodyPreview: z.string(),
    payloadJson: z.record(z.unknown()),
  }),
});

async function sendTelegramNotification(subject: string, bodyPreview: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const text = `ExpensePilot\n${subject}\n${bodyPreview}`;
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
      }),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ipHash = hashClientIp(getClientIpFromRequest(req));
    const rate = await consumeScopedRateLimit({
      key: `webhook:${ipHash}`,
      burstMax: 20,
      dailyMax: 100,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        {
          delivered: false,
          deliveryStatus: "failed",
          reason: "Webhook dispatch rate limit exceeded.",
          resetSeconds: rate.resetSeconds,
        },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = DispatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ delivered: false, reason: "Invalid payload." }, { status: 400 });
    }

    const telegramDelivered = await sendTelegramNotification(
      parsed.data.event.subject,
      parsed.data.event.bodyPreview
    );

    const targetUrl =
      parsed.data.webhookUrl?.trim() ||
      process.env.EXPENSEPILOT_OUTBOX_WEBHOOK_URL?.trim() ||
      "";

    if (!targetUrl) {
      return NextResponse.json({
        delivered: telegramDelivered,
        deliveryStatus: telegramDelivered ? "delivered" : "logged_local",
      });
    }

    const urlCheck = validatePublicWebhookUrl(targetUrl);
    if (!urlCheck.ok) {
      return NextResponse.json(
        {
          delivered: telegramDelivered,
          deliveryStatus: telegramDelivered ? "delivered" : "failed",
          reason: urlCheck.reason,
          statusCode: 400,
        },
        { status: telegramDelivered ? 200 : 400 }
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(urlCheck.url.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirect: "manual",
        body: JSON.stringify({
          text: `[ExpensePilot] ${parsed.data.event.subject} - ${parsed.data.event.bodyPreview}`,
          ...parsed.data.event,
        }),
        signal: controller.signal,
      });
      if (res.status >= 300 && res.status < 400) {
        return NextResponse.json(
          {
            delivered: telegramDelivered,
            deliveryStatus: telegramDelivered ? "delivered" : "failed",
            reason: "Webhook HTTP redirects are blocked for security.",
            statusCode: res.status,
          },
          { status: telegramDelivered ? 200 : 400 }
        );
      }
      const ok = res.ok || telegramDelivered;
      return NextResponse.json({
        delivered: ok,
        deliveryStatus: ok ? "delivered" : "failed",
        statusCode: res.status,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return NextResponse.json({
      delivered: false,
      deliveryStatus: "failed",
      statusCode: 502,
    });
  }
}
