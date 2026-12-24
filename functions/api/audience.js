const ZONE_ID = "eba152607524213a45249e39b0305fc1";

const GRAPHQL_URL = "https://api.cloudflare.com/client/v4/graphql";

export async function onRequestGet({ env }) {
    try {
        const token = env.CF_ANALYTICS_TOKEN;

        if (!token) {
            throw new Error("CF_ANALYTICS_TOKEN is missing.");
        }

        const end = new Date();
        const start = new Date();

        start.setDate(start.getDate() - 30);

        const query = `
            query AudienceStats(
                $zoneTag: string,
                $start: Time,
                $end: Time
            ) {
                viewer {
                    zones(filter: {
                        zoneTag: $zoneTag
                    }) {
                        httpRequestsAdaptiveGroups(
                            limit: 100
                            filter: {
                                datetime_geq: $start
                                datetime_lt: $end
                                requestSource: "eyeball"
                                clientRequestHttpHost: "nar4frame.com"
                            }
                        ) {
                            sum {
                                visits
                            }
                        }
                    }
                }
            }
        `;

        const response = await fetch(GRAPHQL_URL, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${token}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                query,
                variables: {
                    zoneTag: ZONE_ID,
                    start: start.toISOString(),
                    end: end.toISOString()
                }
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                `Cloudflare HTTP Error ${response.status}: ${JSON.stringify(result)}`
            );
        }

        if (result.errors) {
            throw new Error(
                `Cloudflare GraphQL Error: ${JSON.stringify(result.errors)}`
            );
        }

        const zones = result.data?.viewer?.zones || [];

        if (!zones.length) {
            throw new Error("No analytics zone data returned.");
        }

        const rows = zones[0].httpRequestsAdaptiveGroups || [];

        const totalVisits = rows.reduce((total, row) => {
            return total + Number(row.sum?.visits || 0);
        }, 0);

        return Response.json({
            success: true,
            source: "Cloudflare Zone Analytics",
            domain: "nar4frame.com",
            period: "30 days",
            totalVisits
        });

    } catch (error) {

        return Response.json({
            success: false,
            error: error.message
        }, {
            status: 500
        });

    }
}
