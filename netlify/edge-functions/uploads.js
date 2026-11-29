import { getStore } from "https://esm.sh/@netlify/blobs@8.1.0";

export default async (request, context) => {
  const url = new URL(request.url);
  const key = decodeURIComponent(url.pathname.replace(/^\/static\/uploads\//, ""));
  if (!key) return new Response("Not Found", { status: 404 });

  try {
    const store = getStore("resinbyunze-uploads");
    const entry = await store.getWithMetadata(key, { type: "arrayBuffer" });
    if (!entry) return new Response("Not Found", { status: 404 });
    const contentType = entry.metadata?.contentType || "application/octet-stream";
    return new Response(entry.data, {
      status: 200,
      headers: {
        "content-type": contentType,
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
  } catch (err) {
    return new Response("Not Found", { status: 404 });
  }
};

export const config = {
  path: "/static/uploads/*",
};
