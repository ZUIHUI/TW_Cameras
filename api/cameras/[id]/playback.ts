import { inspectCameraPlayback } from "../../../apps/api/src/adapters/cameraPlayback.js";
import { getCameraCatalog } from "../../../apps/api/src/adapters/cameras.js";
import { cachedJson, toErrorResponse } from "../../../apps/api/src/vercel.js";

export default {
  async fetch(request: Request) {
    try {
      const pathnameParts = new URL(request.url).pathname.split("/");
      const id = decodeURIComponent(pathnameParts.at(-2) || "");
      const catalog = await getCameraCatalog();
      const camera = catalog.value.cameras.find((item) => item.id === id);

      if (!camera) {
        return Response.json({ error: "Camera not found" }, { status: 404 });
      }

      return cachedJson({
        playback: await inspectCameraPlayback(camera)
      });
    } catch (error) {
      return toErrorResponse(error);
    }
  }
};
