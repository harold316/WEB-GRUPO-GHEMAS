import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const email = process.argv[2]?.trim();
const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY;

if (!email || !projectId || !clientEmail || !privateKey) {
  console.error(
    "Uso: npm run firebase:doctor -- correo@dominio.com (con FIREBASE_ADMIN_* configurado en .env.local).",
  );
  process.exitCode = 1;
} else {
  const app =
    getApps().find((candidate) => candidate.name === "[DEFAULT]") ??
    initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey: privateKey.replace(/\\n/g, "\n"),
      }),
    });
  const auth = getAuth(app);
  const user = await auth.getUserByEmail(email);
  if (!user.emailVerified || user.disabled) {
    throw new Error(
      "La cuenta debe tener el correo verificado y estar habilitada para aprobarla.",
    );
  }
  await auth.setCustomUserClaims(user.uid, {
    ...user.customClaims,
    clinicRole: "doctor",
    clinicStatus: "approved",
  });
  await auth.revokeRefreshTokens(user.uid);
  console.log(`Rol médico aprobado para ${email}. Iniciá sesión nuevamente.`);
}
