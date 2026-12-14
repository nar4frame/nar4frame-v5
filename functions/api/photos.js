const API = "https://api.github.com";
const OWNER = "nar4frame";
const REPO = "nar4frame-v5";
const BRANCH = "main";
const DATA_PATH = "data/photos.json";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function slugify(s) {
  return s.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "photo";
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

async function readPhotos(token) {
  const file = await gh(
    `/repos/${OWNER}/${REPO}/contents/${DATA_PATH}?ref=${BRANCH}`,
    token
  );

  return {
    photos: JSON.parse(decodeBase64UTF8(file.content)),
    sha: file.sha
  };
}

async function savePhotos(photos, sha, token) {
  const encoded = btoa(
    unescape(encodeURIComponent(JSON.stringify(photos, null, 2)))
  );

  return gh(
    `/repos/${OWNER}/${REPO}/contents/${DATA_PATH}`,
    token,
    {
      method: "PUT",
      body: JSON.stringify({
        message: "Update gallery photo index",
        content: encoded,
        branch: BRANCH,
        sha
      })
    }
  );
}

function authorized(request, env) {
  return env.ADMIN_KEY &&
    request.headers.get("X-Admin-Key") === env.ADMIN_KEY;
}

// GET PHOTO LIST
export async function onRequestGet({ request, env }) {
  try {
    if (!authorized(request, env)) {
      return json({ error: "Unauthorized." }, 401);
    }

    const { photos } = await readPhotos(env.GITHUB_TOKEN);

    return json({
      success: true,
      photos: Array.isArray(photos) ? photos : []
    });

  } catch (error) {
    return json({ success: false, error: error.message }, 500);
  }
}

// UPLOAD PHOTO
export async function onRequestPost({ request, env }) {
  try {
    if (!authorized(request, env)) {
      return json({ error: "Invalid Admin Key." }, 401);
    }

    if (!env.GITHUB_TOKEN) {
      return json({ error: "GITHUB_TOKEN is missing." }, 500);
    }

    const body = await request.json();

    const category = String(body.category || "");
    const title = String(body.title || "").trim();
    const location = String(body.location || "").trim();
    const imageBase64 = String(body.imageBase64 || "");

    if (!["landscape", "nature"].includes(category)) {
      return json({ error: "Invalid collection." }, 400);
    }

    if (!title || title.length > 90) {
      return json({ error: "Invalid photo title." }, 400);
    }

    if (!imageBase64 || imageBase64.length > 9500000) {
      return json({ error: "Image missing or too large." }, 400);
    }

    const now = new Date();

    const stamp = now.toISOString()
      .replace(/[-:T.Z]/g, "")
      .slice(0, 14);

    const filename =
      `${category}-${stamp}-${slugify(title)}.webp`;

    const imagePath = `images/uploads/${filename}`;

    const { photos, sha } = await readPhotos(env.GITHUB_TOKEN);

    const upload = await gh(
      `/repos/${OWNER}/${REPO}/contents/${imagePath}`,
      env.GITHUB_TOKEN,
      {
        method: "PUT",
        body: JSON.stringify({
          message: `Add ${category} photo: ${title}`,
          content: imageBase64,
          branch: BRANCH
        })
      }
    );

    const photo = {
      id: `${stamp}-${slugify(title)}`,
      category,
      title,
      location,
      image: imagePath,
      createdAt: now.toISOString()
    };

    photos.unshift(photo);

    await savePhotos(photos, sha, env.GITHUB_TOKEN);

    return json({
      success: true,
      message: "Photo uploaded successfully.",
      photo
    });

  } catch (error) {
    return json({
      success: false,
      error: error.message || "Upload failed."
    }, 500);
  }
}

// DELETE PHOTO
export async function onRequestDelete({ request, env }) {
  try {
    if (!authorized(request, env)) {
      return json({ error: "Invalid Admin Key." }, 401);
    }

    if (!env.GITHUB_TOKEN) {
      return json({ error: "GITHUB_TOKEN is missing." }, 500);
    }

    const body = await request.json();
    const id = String(body.id || "");

    if (!id) {
      return json({ error: "Photo ID is required." }, 400);
    }

    const { photos, sha } = await readPhotos(env.GITHUB_TOKEN);

    const index = photos.findIndex(photo => photo.id === id);

    if (index === -1) {
      return json({ error: "Photo not found." }, 404);
    }

    const photo = photos[index];

    if (
      typeof photo.image !== "string" ||
      !photo.image.startsWith("images/uploads/") ||
      photo.image.includes("..")
    ) {
      return json({
        error: "Invalid image path. Photo was not deleted."
      }, 400);
    }

    // Remove from gallery database first
    photos.splice(index, 1);

    await savePhotos(photos, sha, env.GITHUB_TOKEN);

    // Delete image from GitHub
    let imageDeleted = false;

    try {
      const imageFile = await gh(
        `/repos/${OWNER}/${REPO}/contents/${photo.image}?ref=${BRANCH}`,
        env.GITHUB_TOKEN
      );

      await gh(
        `/repos/${OWNER}/${REPO}/contents/${photo.image}`,
        env.GITHUB_TOKEN,
        {
          method: "DELETE",
          body: JSON.stringify({
            message: `Delete photo: ${photo.title}`,
            sha: imageFile.sha,
            branch: BRANCH
          })
        }
      );

      imageDeleted = true;

    } catch (error) {
      return json({
        success: true,
        warning: "Photo removed from gallery, but image cleanup failed.",
        details: error.message
      });
    }

    return json({
      success: true,
      imageDeleted,
      message: "Photo deleted successfully."
    });

  } catch (error) {
    return json({
      success: false,
      error: error.message || "Delete failed."
    }, 500);
  }
}
