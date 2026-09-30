import "dotenv/config";
import { checkMail } from "../server/mail";
import { serverMode } from "../server/runtime";
if (!serverMode)
  throw new Error("Cette vérification nécessite DEPLOYMENT_MODE=server.");
try {
  await checkMail();
  console.log(
    "Origines HTTPS et configuration validées. Connexion SMTP/TLS réussie (aucun e-mail envoyé).",
  );
} catch {
  console.error(
    "Vérification SMTP échouée. Vérifiez l’hôte, le port, le mode TLS et les identifiants dans votre fichier privé.",
  );
  process.exitCode = 1;
}
