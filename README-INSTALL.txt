nar4frame V5 Admin Upload

Files in this package go into the ROOT of the nar4frame-v5 GitHub repository:
- admin/index.html
- functions/api/photos.js
- data/photos.json
- gallery-addon.js

Storage: uploaded WebP files and metadata are committed to the nar4frame-v5 GitHub repository. Cloudflare Pages redeploys after the commits. No R2, KV, paid database, or external image host.

Cloudflare Pages project nar4frame-v5 > Settings > Variables and Secrets:
- ADMIN_KEY (Secret): create a long private password.
- GITHUB_TOKEN (Secret): GitHub fine-grained personal access token restricted to nar4frame-v5, Repository permissions Contents: Read and write.
Never put either secret in HTML or share it in chat.

In gallery.html add this immediately before </body>:
<script src="gallery-addon.js"></script>

The existing manually coded Gallery cards are kept. New Admin uploads appear above them after deployment completes.
Browser resizes images to max 1800px wide and WebP quality 84%; max upload 7 MB.
