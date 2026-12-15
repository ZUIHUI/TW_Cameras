import assert from "node:assert/strict";
import test from "node:test";
import { getNtpcCameraId, resolveNtpcCameraHlsUrl } from "../src/ntpcCameraStream.js";

const camera = {
  sourceCameraId: "C000483",
  streamUrl: "https://atis.ntpc.gov.tw/ATIS/ShowFrame4CCTV/C000483"
};

test("C000483 resolves the official API response to a direct HLS URL", async () => {
  let requestedUrl = "";
  const fetcher: typeof fetch = async (input) => {
    requestedUrl = input.toString();
    return Response.json({
      status: 200,
      data: {
        deviceId: "C000483",
        url: "https://cctvatis5.ntpc.gov.tw/flv/C000483"
      }
    });
  };

  assert.equal(getNtpcCameraId(camera), "C000483");
  assert.equal(
    await resolveNtpcCameraHlsUrl(camera, fetcher),
    "https://cctvatis5.ntpc.gov.tw/hls/C000483/live.m3u8"
  );
  assert.equal(requestedUrl, "https://apiatis.ntpc.gov.tw/atis-api/device/queryCCTVURL/C000483");
});

test("New Taipei resolver rejects mismatched cameras and untrusted stream hosts", async () => {
  assert.equal(
    getNtpcCameraId({
      sourceCameraId: "C999999",
      streamUrl: camera.streamUrl
    }),
    undefined
  );

  await assert.rejects(
    resolveNtpcCameraHlsUrl(
      camera,
      async () => Response.json({ data: { deviceId: "C000483", url: "https://example.com/flv/C000483" } })
    ),
    /不受信任/
  );

  await assert.rejects(
    resolveNtpcCameraHlsUrl(
      camera,
      async () =>
        Response.json({ data: { deviceId: "C999999", url: "https://cctvatis5.ntpc.gov.tw/flv/C000483" } })
    ),
    /編號不符/
  );
});

test("switching cameras stops a pending New Taipei stream lookup", async () => {
  const controller = new AbortController();
  let requestSignal: AbortSignal | null | undefined;
  const pending = resolveNtpcCameraHlsUrl(camera, (_url, options) => {
    requestSignal = options?.signal;
    return new Promise<Response>((_, reject) => {
      requestSignal?.addEventListener("abort", () => reject(new DOMException("Cancelled", "AbortError")));
    });
  }, controller.signal);
  controller.abort();
  assert.equal(requestSignal?.aborted, true);
  await assert.rejects(pending);
});
