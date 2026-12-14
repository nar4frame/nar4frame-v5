export async function onRequestGet({ env }) {
    try {
        const query = `
            query {
                viewer {
                    accounts {
                        accountTag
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
