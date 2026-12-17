const API = "https://api.github.com";
const OWNER = "nar4frame";
const REPO = "nar4frame-v5";
const BRANCH = "main";
const DATA_PATH = "data/photos.json";
const HOMEPAGE_PATH = "data/homepage.json";

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store"
        }
    });
}

async function gh(path, token, options = {}) {
    const response = await fetch(API + path, {
        ...options,
        headers: {
            "Accept": "application/vnd.github+json",
            "Authorization": `Bearer ${token}`,
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "nar4frame-v5-admin",
            ...(options.headers || {})
        }
    });

    const raw = await response.text();
    let data = {};

    try {
        data = JSON.parse(raw);
    } catch {
        data = { message: raw };
    }

    if (!response.ok) {
        throw new Error(
            `GitHub API ${response.status}: ${data.message || "Unknown error"}`
        );
    }

    return data;
}

function decodeBase64UTF8(content) {
    const binary = atob(content.replace(/\n/g, ""));
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
}

async function getPhotos(token) {
    const file = await gh(
        `/repos/${OWNER}/${REPO}/contents/${DATA_PATH}?ref=${BRANCH}`,
        token
    );

    return {
        sha: file.sha,
        photos: JSON.parse(decodeBase64UTF8(file.content))
    };
}

// READ HOMEPAGE CONFIGURATION
async function getHomepageConfig(token) {
    const file = await gh(
        `/repos/${OWNER}/${REPO}/contents/${HOMEPAGE_PATH}?ref=${BRANCH}`,
        token
    );

    return JSON.parse(decodeBase64UTF8(file.content));
}

// LOAD PHOTO LIST
export async function onRequestGet({ request, env }) {
    try {
        if (!env.ADMIN_KEY || !env.GITHUB_TOKEN) {
            return json({ error: "Admin is not configured." }, 500);
        }

        if (request.headers.get("X-Admin-Key") !== env.ADMIN_KEY) {
            return json({ error: "Invalid Admin Key." }, 401);
        }

        const { photos } = await getPhotos(env.GITHUB_TOKEN);

        return json({
            success: true,
            photos
        });

    } catch (error) {
        return json({
            success: false,
            error: error.message
        }, 500);
    }
}

// DELETE PHOTO
export async function onRequestDelete({ request, env }) {
    try {
        if (!env.ADMIN_KEY || !env.GITHUB_TOKEN) {
            return json({ error: "Admin is not configured." }, 500);
        }

        if (request.headers.get("X-Admin-Key") !== env.ADMIN_KEY) {
            return json({ error: "Invalid Admin Key." }, 401);
        }

        const body = await request.json();
        const photoId = String(body.id || "");

        if (!photoId) {
            return json({ error: "Photo ID is required." }, 400);
        }

        const { sha, photos } = await getPhotos(env.GITHUB_TOKEN);

        const photo = photos.find(item => item.id === photoId);

        if (!photo) {
            return json({ error: "Photo not found." }, 404);
        }

        // CHECK HOMEPAGE PHOTO REFERENCES
        const homepage = await getHomepageConfig(env.GITHUB_TOKEN);

        const homepageSlots = [
            "featuredLandscape",
            "featuredNature",
            "landscapeCover",
            "natureCover"
        ];

        const usedInHomepage = homepageSlots.some(
            slot => homepage[slot] === photoId
        );

        if (usedInHomepage) {
            return json({
                success: false,
                error: "This photo is currently used on the Homepage. Replace or unselect it in Homepage Management before deleting."
            }, 409);
        }

        const imagePath = String(photo.image || "");

        if (
            !imagePath.startsWith("images/") ||
            imagePath.includes("..") ||
            imagePath.startsWith("/") ||
            imagePath.includes("\\")
        ) {
            return json({ error: "Invalid image path." }, 400);
        }

        // REMOVE PHOTO FROM DATABASE
        const updatedPhotos = photos.filter(
            item => item.id !== photoId
        );

        const encoded = btoa(
            unescape(
                encodeURIComponent(
                    JSON.stringify(updatedPhotos, null, 2)
                )
            )
        );

        await gh(
            `/repos/${OWNER}/${REPO}/contents/${DATA_PATH}`,
            env.GITHUB_TOKEN,
            {
                method: "PUT",
                body: JSON.stringify({
                    message: `Delete photo: ${photo.title}`,
                    content: encoded,
                    sha,
                    branch: BRANCH
                })
            }
        );

        // DELETE PHYSICAL IMAGE FROM GITHUB
        let imageDeleted = false;

        try {
            const imageFile = await gh(
                `/repos/${OWNER}/${REPO}/contents/${imagePath}?ref=${BRANCH}`,
                env.GITHUB_TOKEN
            );

            await gh(
                `/repos/${OWNER}/${REPO}/contents/${imagePath}`,
                env.GITHUB_TOKEN,
                {
                    method: "DELETE",
                    body: JSON.stringify({
                        message: `Delete image: ${photo.title}`,
                        sha: imageFile.sha,
                        branch: BRANCH
                    })
                }
            );

            imageDeleted = true;

        } catch (error) {
            return json({
                success: true,
                message: "Photo removed from Gallery, but image file could not be deleted.",
                imageDeleted: false,
                warning: error.message
            });
        }

        return json({
            success: true,
            message: "Photo and image file deleted successfully.",
            imageDeleted: true,
            deleted: photo
        });

    } catch (error) {
        return json({
            success: false,
            error: error.message || "Delete failed."
        }, 500);
    }
}
