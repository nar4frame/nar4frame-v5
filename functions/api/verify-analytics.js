export async function onRequestGet({ env }) {
    try {
        const end = new Date();
        const start = new Date();
        start.setDate(start.getDate() - 30);

        const query = `
            query {
                viewer {
                    accounts(filter: {
                        accountTag: "12ccbc16e60764e29cfc03d0f9412246"
                    }) {
                        rumPageloadEventsAdaptiveGroups(
                            limit: 100
                            filter: {
                                datetime_geq: "${start.toISOString()}"
                                datetime_leq: "${end.toISOString()}"
                            }
                        ) {
                            count
                            sum {
                                visits
                            }
                            dimensions {
                                siteTag
                                countryName
                            }
                        }
                    }
                }
            }
        `;

        const response = await fetch(
            "https://api.cloudflare.com/client/v4/graphql",
            {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${env.CF_ANALYTICS_TOKEN}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ query })
            }
        );

        const result = await response.json();

        return Response.json({
            http_status: response.status,
            data: result.data || null,
            errors: result.errors || []
        });

    } catch (error) {
        return Response.json({
            success: false,
            error: error.message
        }, { status: 500 });
    }
}
