import { createServer } from "node:tls";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
export function smtpFixture(dir: string) {
  const key = join(dir, "smtp.key"),
    cert = join(dir, "smtp.pem");
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      key,
      "-out",
      cert,
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=DNS:localhost,DNS:smtp,IP:127.0.0.1",
    ],
    { stdio: "ignore" },
  );
  return createSMTPServer(key, cert);
}
export function createSMTPServer(key: string, cert: string) {
  const messages: { to: string; text: string }[] = [];
  const state = { reject: false };
  const server = createServer(
    { key: readFileSync(key), cert: readFileSync(cert) },
    (socket) => {
      socket.setEncoding("utf8");
      socket.write("220 smtp.test ESMTP\r\n");
      let buffer = "",
        data = false,
        text = "",
        to = "";
      socket.on("error", () => {});
      socket.on("data", (chunk) => {
        buffer += chunk;
        let index: number;
        while ((index = buffer.indexOf("\r\n")) >= 0) {
          const line = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          if (data) {
            if (line === ".") {
              if (!state.reject)
                messages.push({
                  to,
                  text: text
                    .replace(/=\r?\n/g, "")
                    .replace(/=([0-9A-F]{2})/g, (_, h) =>
                      String.fromCharCode(parseInt(h, 16)),
                    ),
                });
              data = false;
              text = "";
              socket.write(
                state.reject ? "550 rejected for test\r\n" : "250 accepted\r\n",
              );
            } else text += line + "\r\n";
          } else if (/^EHLO|^HELO/.test(line))
            socket.write("250-smtp.test\r\n250 PIPELINING\r\n");
          else if (/^RCPT TO:/i.test(line)) {
            to = line.match(/<([^>]+)>/)?.[1] || "";
            socket.write("250 OK\r\n");
          } else if (line === "DATA") {
            data = true;
            socket.write("354 go\r\n");
          } else if (line === "QUIT") socket.end("221 bye\r\n");
          else socket.write("250 OK\r\n");
        }
      });
    },
  );
  return { server, cert, messages, state };
}
