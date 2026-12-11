const defaultResponseBytes = 8 * 1024 * 1024;
const errorResponseBytes = 64 * 1024;
export class UpstreamResponseTooLarge extends Error {
  constructor() {
    super("La réponse du service distant dépasse la limite autorisée.");
  }
}

// Fetch delivers decoded bytes. Count them even if the server omits its length
// or compresses the response. Stream cancellation propagates to the transport.
export function limitedResponse(
  response: Response,
  maxBytes = response.ok ? defaultResponseBytes : errorResponseBytes,
): Response {
  if (!response.body) return response;
  let bytes = 0;
  const body = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        if (bytes > maxBytes) throw new UpstreamResponseTooLarge();
        controller.enqueue(chunk);
      },
    }),
  );
  const limited = new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
  Object.defineProperty(limited, "url", { value: response.url });
  return limited;
}
