const ACCOUNT_ID = "12ccb16e60764e29cf03d0f9412246";
const SITE_TAG = "ae3d1a597a8b4c2db4668274ba8edc42";

const GRAPHQL_URL = "https://api.cloudflare.com/client/v4/graphql";

export async function onRequestGet({ env }) {
    try {
        const token = env.CF_ANALYTICS_TOKEN;

        if (!token) {
            return Response.json(
                { error: "Analytics token is not configured." },
                { status: 500 }
            );
        }

        const end = new Date();
        const start = new Date();

        start.setDate(start.getDate() - 30);

        const query = `
            query {
                viewer {
                    accounts(filter: {
                        accountTag: "${ACCOUNT_ID}"
                    }) {
                        rumPageloadEventsAdaptiveGroups(
                            limit: 100
                            filter: {
                                siteTag: "${SITE_TAG}"
                                datetime_geq: "${start.toISOString()}"
                                datetime_leq: "${end.toISOString()}"
                            }
                            orderBy: [sum_visits_DESC]
                        ) {
                            count
                            sum {
                                visits
                            }
                            dimensions {
                                countryName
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
            body: JSON.stringify({ query })
        });

        if (!response.ok) {
            throw new Error("Cloudflare Analytics request failed.");
        }

        const result = await response.json();

        if (result.errors) {
            throw new Error("Cloudflare GraphQL returned an error.");
        }

        const accounts = result.data?.viewer?.accounts || [];

        const rows =
            accounts[0]?.rumPageloadEventsAdaptiveGroups || [];

        const countries = rows.map(row => ({
            country: row.dimensions.countryName,
            visits: row.sum?.visits || 0
        }));

        const totalVisits = countries.reduce(
            (total, item) => total + item.visits,
            0
        );

        return Response.json(
            {
                success: true,
                period: "30 days",
                totalVisits,
                countries
            },
            {
                headers: {
                    "Cache-Control": "public, max-age=1800"
                }
            }
        );

    } catch (error) {
        return Response.json(
            {
                success: false,
                error: "Unable to retrieve audience statistics."
            },
            { status: 500 }
        );
    }
}
