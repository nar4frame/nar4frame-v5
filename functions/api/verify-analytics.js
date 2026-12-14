export async function onRequestGet({ env }) {
  try {
    const token = env.CF_ANALYTICS_TOKEN;

    if (!token) {
      return Response.json({
        success: false,
        error: "CF_ANALYTICS_TOKEN is missing."
      }, { status: 500 });
    }

    const response = await fetch(
      "https://api.cloudflare.com/client/v4/user/tokens/verify",
      {
        method: "GET",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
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

  } catch (error) {
    return Response.json({
      success: false,
      error: error.message
    }, { status: 500 });
  }
}
