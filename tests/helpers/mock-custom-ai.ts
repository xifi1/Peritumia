import { createServer } from "node:http";

export async function mockCustomAI(content = "Réponse IA simulée.") {
  const requests: { path: string; authorization?: string; body: any }[] = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    requests.push({
      path: req.url!,
      authorization: req.headers.authorization,
      body: raw ? JSON.parse(raw) : undefined,
    });
    res.setHeader("Content-Type", "application/json");
    if (req.url?.endsWith("/models"))
      res.end(
        JSON.stringify({
          data: [{ id: "local-test-model", name: "Modèle fictif" }],
        }),
      );
    else if (req.url?.endsWith("/chat/completions"))
      res.end(
        JSON.stringify({
          choices: [
            {
              message: { role: "assistant", content },
              finish_reason: "stop",
            },
          ],
        }),
      );
    else {
      res.statusCode = 404;
      res.end("{}");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}
