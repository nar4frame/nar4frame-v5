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

// CHECK GITHUB API
export async function onRequestGet({ env }) {
  if (!env.GITHUB_TOKEN) {
    return json({ error: "GITHUB_TOKEN is missing." }, 500);
  }

  const headers = {
    "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "nar4frame-v5-admin"
  };

  async function check(url) {
    const response = await fetch(url, { headers });
    const raw = await response.text();

    return {
      status: response.status,
      response: raw,
      request_id: response.headers.get("X-GitHub-Request-Id"),
      rate_limit: response.headers.get("X-RateLimit-Remaining"),
      accepted_permissions: response.headers.get(
        "X-Accepted-GitHub-Permissions"
      )
    };
  }

  const user = await check(`${API}/user`);

  const repository = await check(
    `${API}/repos/${OWNER}/${REPO}`
  );

  return json({
    github_authentication: user,
    repository_access: repository
  });
}

// UPLOAD PHOTO
export async function onRequestPost({ request, env }) {
  try {
    if (!env.ADMIN_KEY || !env.GITHUB_TOKEN) {
      return json({
        error: "Admin is not configured in Cloudflare."
      }, 500);
    }

    if (request.headers.get("X-Admin-Key") !== env.ADMIN_KEY) {
      return json({ error: "Invalid Admin Key." }, 401);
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
      return json({
        error: "Enter a title (maximum 90 characters)."
      }, 400);
    }

    if (!imageBase64 || imageBase64.length > 9500000) {
      return json({
        error: "Image missing or too large."
      }, 400);
    }

    const now = new Date();

    const stamp = now.toISOString()
      .replace(/[-:T.Z]/g, "")
      .slice(0, 14);

    const filename =
      `${category}-${stamp}-${slugify(title)}.webp`;

    const imagePath = `images/uploads/${filename}`;
    const token = env.GITHUB_TOKEN;

    // READ PHOTO DATABASE
    let photos = [];
    let dataSha = null;

    try {
      const old = await gh(
        `/repos/${OWNER}/${REPO}/contents/${DATA_PATH}?ref=${BRANCH}`,
        token
      );

      dataSha = old.sha;
      photos = JSON.parse(decodeBase64UTF8(old.content));

      if (!Array.isArray(photos)) {
        photos = [];
      }

    } catch (error) {
      if (!error.message.includes("GitHub API 404")) {
        throw error;
      }
    }

    // UPLOAD IMAGE
    await gh(
      `/repos/${OWNER}/${REPO}/contents/${imagePath}`,
      token,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          message: `Add ${category} photo: ${title}`,
          content: imageBase64,
          branch: BRANCH
        })
      }
    );

    // ADD PHOTO INFORMATION
    const photo = {
      id: `${stamp}-${slugify(title)}`,
      category,
      title,
      location,
      image: imagePath,
      createdAt: now.toISOString()
    };

    photos.unshift(photo);

    const encoded = btoa(
      unescape(
        encodeURIComponent(
          JSON.stringify(photos, null, 2)
        )
      )
    );

    // UPDATE PHOTO DATABASE
    await gh(
      `/repos/${OWNER}/${REPO}/contents/${DATA_PATH}`,
      token,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          message: "Update gallery photo index",
          content: encoded,
          branch: BRANCH,
          ...(dataSha ? { sha: dataSha } : {})
        })
      }
    );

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
