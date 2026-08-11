import { getRenderedRadarImage } from "../apps/api/src/adapters/radarImage.js";
import { RADAR_IMAGE_CACHE_HEADERS, toErrorResponse } from "../apps/api/src/vercel.js";

export default {
  async fetch() {
    try {
      const image = await getRenderedRadarImage();
      return new Response(new Uint8Array(image.value), {
        headers: {
          ...RADAR_IMAGE_CACHE_HEADERS,
          "content-type": "image/png"
        }
      });
    } catch (error) {
      return toErrorResponse(error);
    }
  }
};
