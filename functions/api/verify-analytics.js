export async function onRequestGet({ env }) {
    const response = await fetch(
        "https://api.cloudflare.com/client/v4/accounts/12ccbc16e60764e29cfc03d0f9412246/tokens/verify",
        {
            headers: {
                "Authorization": `Bearer ${env.CF_ANALYTICS_TOKEN}`
            }
        }
    );

    const result = await response.json();

    return Response.json({
        http_status: response.status,
        success: result.success,
        result: result.result || null,
        errors: result.errors || []
    });
}
