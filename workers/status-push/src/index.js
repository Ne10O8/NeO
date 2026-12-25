import { sendPushNotification } from "@mmmike/web-push/send";

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", ...headers }
});

function corsHeaders(env) {
  return {
    "access-control-allow-origin": env.ALLOWED_ORIGIN,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "vary": "Origin"
  };
}

function endpointKey(endpoint) {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint))
    .then((digest) => [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, "0")).join(""));
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const headers = corsHeaders(env);
    if (!origin || origin !== env.ALLOWED_ORIGIN) {
      return new Response("Forbidden", { status: 403 });
    }
    if (request.method === "OPTIONS") return new Response(null, { headers });

    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/vapid-public-key") {
      return json({ publicKey: env.VAPID_PUBLIC_KEY }, 200, headers);
    }

    if (request.method === "POST" && url.pathname === "/subscribe") {
      let subscription;
      try { subscription = await request.json(); } catch (_) {
        return json({ error: "Invalid JSON" }, 400, headers);
      }
      try {
        const endpoint = new URL(subscription?.endpoint);
        if (endpoint.protocol !== "https:" || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
          return json({ error: "Invalid push subscription" }, 400, headers);
        }
        const key = await endpointKey(subscription.endpoint);
        await env.PUSH_KV.put(`sub:${key}`, JSON.stringify(subscription));
        return json({ ok: true }, 201, headers);
      } catch (_) {
        return json({ error: "Invalid push subscription" }, 400, headers);
      }
    }

    if (request.method === "POST" && url.pathname === "/unsubscribe") {
      let endpoint;
      try { endpoint = (await request.json())?.endpoint; } catch (_) {
        return json({ error: "Invalid JSON" }, 400, headers);
      }
      if (typeof endpoint !== "string") return json({ error: "Missing endpoint" }, 400, headers);
      await env.PUSH_KV.delete(`sub:${await endpointKey(endpoint)}`);
      return json({ ok: true }, 200, headers);
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true }, 200, headers);
    }
    return json({ error: "Not found" }, 404, headers);
  },

  async scheduled(_controller, env) {
    const response = await fetch(`${env.RTDB_URL}/neo/status.json`);
    if (!response.ok) throw new Error(`Realtime Database read failed: ${response.status}`);
    const status = await response.json();
    const code = String(status?.code ?? "");
    const previousCode = await env.PUSH_KV.get("last-status-code");

    // First run establishes a baseline; it must not send a false notification.
    if (previousCode === null) {
      await env.PUSH_KV.put("last-status-code", code);
      return;
    }
    if (previousCode === code) return;
    await env.PUSH_KV.put("last-status-code", code);

    const payload = {
      title: "NE10O8 상태 변경",
      body: `상태가 ${previousCode || "알 수 없음"}에서 ${code || "알 수 없음"}(으)로 변경되었습니다.`,
      url: "./index.html",
      tag: "ne10o8-status"
    };

    let cursor;
    do {
      const page = await env.PUSH_KV.list({ prefix: "sub:", cursor, limit: 1000 });
      await Promise.all(page.keys.map(async ({ name }) => {
        const raw = await env.PUSH_KV.get(name);
        if (!raw) return;
        try {
          const subscription = JSON.parse(raw);
          const delivered = await sendPushNotification(subscription, payload, {
            publicKey: env.VAPID_PUBLIC_KEY,
            privateKey: env.VAPID_PRIVATE_KEY,
            subject: env.VAPID_SUBJECT
          });
          if (!delivered) await env.PUSH_KV.delete(name);
        } catch (error) {
          console.error("Push delivery failed", error);
        }
      }));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
  }
};
