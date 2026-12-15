const ACCOUNT_ID = "12ccbc16e60764e29cfc03d0f9412246";
const SITE_TAG = "dc4e88d88af74072923afab47efbbc9e";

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
            query {
                viewer {
                    accounts(filter: {
                        accountTag: "${ACCOUNT_ID}"
                    }) {
                        allSites: rumPageloadEventsAdaptiveGroups(
                            limit: 10
                            filter: {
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
                                requestHost
                            }
                        }

                        selectedSite: rumPageloadEventsAdaptiveGroups(
                            limit: 10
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
                                requestHost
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

        const result = await response.json();

        if (!response.ok || result.errors) {
            throw new Error(JSON.stringify(result.errors || result));
        }

        const accounts = result.data?.viewer?.accounts || [];
        const account = accounts[0];

        if (!account) {
            throw new Error("Account not found or token has no access.");
        }

        return Response.json({
            success: true,
            diagnostic: true,
            accountCount: accounts.length,
            withoutSiteTag: {
                rowCount: account.allSites.length,
                data: account.allSites
            },
            withSiteTag: {
                rowCount: account.selectedSite.length,
                data: account.selectedSite
            }
        });

    } catch (error) {
        return Response.json({
            success: false,
            error: error.message
        }, { status: 500 });
    }
}
