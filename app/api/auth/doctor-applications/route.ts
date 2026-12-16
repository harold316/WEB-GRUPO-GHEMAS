import { getFirebaseAdminAuth, getFirebaseAdminFirestore, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { FieldValue } from "firebase-admin/firestore";
import { hasSameOrigin, jsonError } from "@/lib/firebase/http";

export const runtime = "nodejs";

const applicationsCollection = "clinicDoctorApplications";

function isAuthError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    error.code.startsWith("auth/")
  );
}

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) {
    return jsonError("Solicitud no permitida.", 403);
  }
  if (!isFirebaseAdminConfigured()) {
    return jsonError("La autenticación de Firebase aún no está configurada.", 503);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("El cuerpo de la solicitud no es válido.", 400);
  }
  if (!body || typeof body !== "object") {
    return jsonError("El cuerpo de la solicitud no es válido.", 400);
  }

  const idToken = "idToken" in body ? body.idToken : undefined;
  const fullName =
    "fullName" in body && typeof body.fullName === "string"
      ? body.fullName.trim().replace(/\s+/g, " ")
      : "";
  const licenseNumber =
    "licenseNumber" in body && typeof body.licenseNumber === "string"
      ? body.licenseNumber.trim()
      : "";
  const photoDataUrl =
    "photoDataUrl" in body && typeof body.photoDataUrl === "string"
      ? body.photoDataUrl
      : "";
  if (typeof idToken !== "string" || idToken.length === 0 || idToken.length > 10_000) {
    return jsonError("La credencial no es válida.", 400);
  }
  if (fullName.length < 2 || fullName.length > 120) {
    return jsonError("Ingresá un nombre completo válido.", 400);
  }
  if (licenseNumber.length < 2 || licenseNumber.length > 80) {
    return jsonError("Ingresá una matrícula profesional válida.", 400);
  }
  if (
    photoDataUrl &&
    (!/^data:image\/(png|jpe?g|webp);base64,/.test(photoDataUrl) ||
      photoDataUrl.length > 350_000)
  ) {
    return jsonError("La foto del profesional no es v?lida o es demasiado grande.", 400);
  }

  const auth = getFirebaseAdminAuth();
  let decodedToken;
  try {
    decodedToken = await auth.verifyIdToken(idToken, true);
  } catch (error) {
    if (isAuthError(error)) {
      return jsonError("La sesión de Firebase no es válida.", 401);
    }
    throw error;
  }
  if (!decodedToken.email) {
    return jsonError("La cuenta necesita un correo electrónico.", 400);
  }
  if (decodedToken.auth_time < Math.floor(Date.now() / 1000) - 5 * 60) {
    return jsonError("Iniciá sesión nuevamente para enviar la solicitud.", 401);
  }

  const user = await auth.getUser(decodedToken.uid);
  const currentRole = user.customClaims?.clinicRole;
  const currentStatus = user.customClaims?.clinicStatus;
  if (currentRole === "admin") {
    return jsonError("Las cuentas de administrador no pueden solicitar rol médico.", 403);
  }
  if (
    currentRole === "doctor" &&
    (currentStatus === "approved" || currentStatus === undefined)
  ) {
    return jsonError("Esta cuenta ya tiene acceso médico aprobado.", 409);
  }
  if (
    currentRole !== undefined &&
    currentRole !== "patient" &&
    currentRole !== "doctor"
  ) {
    return jsonError("El rol de esta cuenta no es válido.", 403);
  }

  try {
    const firestore = getFirebaseAdminFirestore();
    const applicationRef = firestore
      .collection(applicationsCollection)
      .doc(decodedToken.uid);
    const existingApplication = await applicationRef.get();
    if (existingApplication.data()?.status === "pending") {
      await auth.setCustomUserClaims(user.uid, {
        ...user.customClaims,
        clinicRole: "doctor",
        clinicStatus: "pending",
      });
      return Response.json(
        { ok: true },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    await auth.updateUser(user.uid, { displayName: fullName });
    await applicationRef.set({
      email: decodedToken.email,
      fullName,
      licenseNumber,
      photoDataUrl: photoDataUrl || null,
      status: "pending",
      createdAt: FieldValue.serverTimestamp(),
      reviewedAt: null,
      reviewedBy: null,
    });
    await auth.setCustomUserClaims(user.uid, {
      ...user.customClaims,
      clinicRole: "doctor",
      clinicStatus: "pending",
    });
  } catch (error) {
    console.error("[doctor-applications] Failed to save application.", error);
    return jsonError(
      "No se pudo guardar la solicitud médica. Verificá la configuración de Firebase Admin y Cloud Firestore.",
      500,
    );
  }

  return Response.json(
    { ok: true },
    {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
