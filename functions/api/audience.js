const VISITOR_PREFIX = "visitor:";
const HISTORICAL_BASELINE = 9090;

function isBot(userAgent) {
    return /bot|crawler|spider|headless|curl|wget|python|monitor|preview|facebookexternalhit|whatsapp|telegram/i.test(userAgent);
}

export async function onRequestGet({ request, env }) {
    try {
        const kv = env.VISITOR_STATS;

        if (!kv) {
            throw new Error("VISITOR_STATS binding is missing.");
        }

        const userAgent = request.headers.get("User-Agent") || "";

        if (isBot(userAgent)) {
            return Response.json({
                success: true,
                totalVisits: await getTotalVisitors(kv)
            });
        }

        const cookieHeader = request.headers.get("Cookie") || "";
        const cookieMatch = cookieHeader.match(/(?:^|;\s*)nr_visitor_id=([a-f0-9-]+)/i);

        let visitorId = cookieMatch?.[1];

        const headers = new Headers({
            "Cache-Control": "no-store"
        });

        if (!visitorId) {
            visitorId = crypto.randomUUID().replace(/-/g, "");

            await kv.put(
                `${VISITOR_PREFIX}${visitorId}`,
                new Date().toISOString()
            );

            headers.append(
                "Set-Cookie",
                `nr_visitor_id=${visitorId}; Max-Age=315360000; Path=/; Secure; SameSite=Lax`
            );
        }

        const totalVisits = await getTotalVisitors(kv);

        return Response.json({
            success: true,
            source: "Cloudflare KV",
            domain: "nar4frame.com",
            period: "Lifetime",
            totalVisits
        }, { headers });

    } catch (error) {
        return Response.json({
            success: false,
            error: error.message
        }, {
            status: 500,
            headers: {
                "Cache-Control": "no-store"
            }
        });
    }
}

async function getTotalVisitors(kv) {
    let total = HISTORICAL_BASELINE;
    let cursor;

    do {
        const result = await kv.list({
            prefix: VISITOR_PREFIX,
            limit: 1000,
            cursor
        });

        total += result.keys.length;
        cursor = result.list_complete ? undefined : result.cursor;

    } while (cursor);

    return total;
}
