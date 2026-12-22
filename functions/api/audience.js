const ZONE_ID = "eba152607524213a45249e39b0305fc1";

const GRAPHQL_URL = "https://api.cloudflare.com/client/v4/graphql";

const CONTINENTS = {
    Asia: "AF AM AZ BD BH BN BT CN CY GE HK ID IL IN IQ IR JO JP KG KH KR KW KZ LA LB LK MM MN MO MV MY NP OM PH PK PS QA SA SG SY TH TJ TM TR TW UZ VN YE",

    Europe: "AD AL AT AX BA BE BG BY CH CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SK SM UA VA",

    Africa: "AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RW SC SD SL SN SO SS ST SZ TD TG UG ZA ZM ZW",

    Americas: "AG AR AW BB BZ BO BR BS CA CL CO CR CU DM DO EC GD GY HN HT JM KN LC MX NI PA PE PR PY SR SV TT US UY VC VE",

    Oceania: "AS AU FJ FM GU KI MH MP NC NR NZ PF PG PW SB TO TV VU WS"
};

function getContinent(country) {
    if (!country) return null;

    const code = String(country).trim().toUpperCase();

    for (const [continent, countries] of Object.entries(CONTINENTS)) {
        if (countries.split(" ").includes(code)) {
            return continent;
        }
    }

    return null;
}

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
                    zones(filter: {
                        zoneTag: "${ZONE_ID}"
                    }) {
                        httpRequestsAdaptiveGroups(
                            limit: 100
                            filter: {
                                datetime_geq: "${start.toISOString()}"
                                datetime_lt: "${end.toISOString()}"
                                requestSource: "eyeball"
                                clientRequestHTTPHost: "nar4frame.com"
                            }
                            orderBy: [sum_visits_DESC]
                        ) {
                            sum {
                                visits
                            }
                            dimensions {
                                clientCountryName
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
            throw new Error(
                JSON.stringify(result.errors || result)
            );
        }

        const zones = result.data?.viewer?.zones || [];

        const rows =
            zones[0]?.httpRequestsAdaptiveGroups || [];

        const continents = {
            Asia: 0,
            Europe: 0,
            Americas: 0,
            Africa: 0,
            Oceania: 0
        };

        let totalVisits = 0;

        const rawCountries = [];

        for (const row of rows) {
            const country = row.dimensions?.clientCountryName;
            const visits = Number(row.sum?.visits || 0);

            const continent = getContinent(country);

            totalVisits += visits;

            if (continent) {
                continents[continent] += visits;
            }

            rawCountries.push({
                country,
                visits,
                continent
            });
        }

        return Response.json({
            success: true,
            source: "Cloudflare Zone Analytics",
            domain: "nar4frame.com",
            period: "30 days",
            totalVisits,
            continents,
            rawCountries
        });

    } catch (error) {
        return Response.json({
            success: false,
            error: error.message
        }, { status: 500 });
    }
}
