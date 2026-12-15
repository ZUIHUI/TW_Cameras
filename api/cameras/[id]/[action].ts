import { inspectCameraPlayback } from "../../../apps/api/src/adapters/cameraPlayback.js";
import {
  CAMERA_STREAM_CORS_HEADERS,
  fetchCameraStreamResponse
} from "../../../apps/api/src/adapters/cameraStream.js";
import { getCameraCatalog } from "../../../apps/api/src/adapters/cameras.js";
import { cachedJson, toErrorResponse } from "../../../apps/api/src/vercel.js";

export default {
  async fetch(request: Request) {
    const parts = new URL(request.url).pathname.split("/").filter(Boolean);
    const action = parts.at(-1);
    if (action !== "playback" && action !== "stream") {
      return Response.json({ error: "Unknown camera action" }, { status: 404 });
    }

    if (action === "stream" && request.method === "OPTIONS") {
      return new Response(null, {
        headers: CAMERA_STREAM_CORS_HEADERS,
        status: 204
      });
    }

    try {
      const id = decodeURIComponent(parts.at(-2) || "");
      const catalog = await getCameraCatalog();
      const camera = catalog.value.cameras.find((item) => item.id === id);

      if (!camera) {
        return Response.json({ error: "Camera not found" }, { status: 404 });
      }

      if (action === "playback") {
        return cachedJson({ playback: await inspectCameraPlayback(camera) });
      }

      return await fetchCameraStreamResponse(camera, request.url, {
        accept: request.headers.get("accept"),
        range: request.headers.get("range"),
        userAgent: request.headers.get("user-agent")
      });
    } catch (error) {
      return toErrorResponse(error);
    }
  }
};
