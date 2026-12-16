import { cookies } from "next/headers";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import {
  getFirebaseAdminAuth,
  getFirebaseAdminFirestore,
  isFirebaseAdminConfigured,
} from "@/lib/firebase/admin";
import { hasSameOrigin, jsonError } from "@/lib/firebase/http";
import { getClinicUser, type ClinicRole } from "@/lib/firebase/session";

export const runtime = "nodejs";

const sessionCookieName = "ghemas_session";
const applicationsCollection = "clinicDoctorApplications";
const usersPerPage = 100;

function getRole(user: {
  customClaims?: Record<string, unknown>;
}): ClinicRole | "unknown" {
  const role = user.customClaims?.clinicRole;
  if (role === "admin" || role === "doctor" || role === "patient") {
    return role;
  }
  return role === undefined ? "patient" : "unknown";
}

async function getAdministrator() {
  const cookieStore = await cookies();
  const user = await getClinicUser(cookieStore.get(sessionCookieName)?.value);
  return user?.role === "admin" ? user : null;
}

function hasErrorCode(error: unknown, code: string) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

export async function GET(request: Request) {
  if (!isFirebaseAdminConfigured()) {
    return jsonError("La autenticación de Firebase aún no está configurada.", 503);
  }
  const administrator = await getAdministrator();
  if (!administrator) {
    return jsonError("Se requiere una sesión de administrador.", 403);
  }

  const pageToken = new URL(request.url).searchParams.get("pageToken") ?? undefined;
  if (pageToken && pageToken.length > 2_000) {
    return jsonError("El cursor de paginación no es válido.", 400);
  }

  const auth = getFirebaseAdminAuth();
  const firestore = getFirebaseAdminFirestore();
  const [userPage, applicationsSnapshot] = await Promise.all([
    auth.listUsers(usersPerPage, pageToken),
    firestore
      .collection(applicationsCollection)
      .where("status", "==", "pending")
      .limit(50)
      .get(),
  ]);
  const users = userPage.users.map((user) => ({
    uid: user.uid,
    email: user.email ?? "",
    displayName: user.displayName ?? "",
    emailVerified: user.emailVerified,
    disabled: user.disabled,
    role: getRole(user),
    clinicStatus:
      typeof user.customClaims?.clinicStatus === "string"
        ? user.customClaims.clinicStatus
        : null,
    createdAt: user.metadata.creationTime,
  }));
  const doctorApplications = await Promise.all(
    applicationsSnapshot.docs.map(async (document) => {
      const application = document.data();
      const user = await auth.getUser(document.id);
      return {
        uid: document.id,
        email: user.email ?? "",
        emailVerified: user.emailVerified,
        fullName:
          typeof application.fullName === "string" ? application.fullName : "",
        licenseNumber:
          typeof application.licenseNumber === "string"
            ? application.licenseNumber
            : "",
        photoDataUrl:
          typeof application.photoDataUrl === "string"
            ? application.photoDataUrl
            : "",
        createdAt:
          application.createdAt instanceof Timestamp
            ? application.createdAt.toDate().toISOString()
            : null,
      };
    }),
  );

  return Response.json(
    {
      users,
      doctorApplications,
      nextPageToken: userPage.pageToken ?? null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(request: Request) {
  if (!hasSameOrigin(request)) {
    return jsonError("Solicitud no permitida.", 403);
  }
  if (!isFirebaseAdminConfigured()) {
    return jsonError("La autenticación de Firebase aún no está configurada.", 503);
  }
  const administrator = await getAdministrator();
  if (!administrator) {
    return jsonError("Se requiere una sesión de administrador.", 403);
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
  const uid = "uid" in body ? body.uid : undefined;
  const role = "role" in body ? body.role : undefined;
  if (
    typeof uid !== "string" ||
    uid.length === 0 ||
    uid.length > 128 ||
    (role !== "doctor" && role !== "patient")
  ) {
    return jsonError("El usuario o el rol solicitado no son válidos.", 400);
  }
  if (uid === administrator.uid) {
    return jsonError("No podés cambiar tu propio rol de administrador.", 403);
  }

  const auth = getFirebaseAdminAuth();
  let user;
  try {
    user = await auth.getUser(uid);
  } catch (error) {
    if (hasErrorCode(error, "auth/user-not-found")) {
      return jsonError("No se encontró la cuenta indicada.", 404);
    }
    throw error;
  }
  if (user.customClaims?.clinicRole === "admin") {
    return jsonError("El rol de administrador sólo se cambia con el comando local.", 403);
  }
  if (user.disabled || !user.emailVerified) {
    return jsonError("La cuenta debe estar habilitada y verificar su correo.", 409);
  }

  const firestore = getFirebaseAdminFirestore();
  const applicationRef = firestore
    .collection(applicationsCollection)
    .doc(user.uid);
  const applicationSnapshot = await applicationRef.get();
  const applicationStatus = applicationSnapshot.data()?.status;

  if (role === "doctor") {
    const alreadyApproved =
      user.customClaims?.clinicRole === "doctor" &&
      (user.customClaims?.clinicStatus === undefined ||
        user.customClaims?.clinicStatus === "approved");
    if (!alreadyApproved && applicationStatus !== "pending") {
      return jsonError(
        "El usuario debe enviar una solicitud médica pendiente antes de aprobarlo.",
        409,
      );
    }
    await auth.setCustomUserClaims(user.uid, {
      ...user.customClaims,
      clinicRole: "doctor",
      clinicStatus: "approved",
    });
    if (applicationStatus === "pending") {
      await applicationRef.update({
        status: "approved",
        reviewedAt: FieldValue.serverTimestamp(),
        reviewedBy: administrator.uid,
      });
    }
  } else {
    if (applicationStatus === "pending") {
      return jsonError(
        "Rechazá primero la solicitud médica pendiente antes de cambiar el rol.",
        409,
      );
    }
    const claims: Record<string, unknown> = {
      ...user.customClaims,
      clinicRole: "patient",
    };
    delete claims.clinicStatus;
    await auth.setCustomUserClaims(user.uid, claims);
  }

  await auth.revokeRefreshTokens(user.uid);
  return Response.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) {
    return jsonError("Solicitud no permitida.", 403);
  }
  if (!isFirebaseAdminConfigured()) {
    return jsonError("La autenticación de Firebase aún no está configurada.", 503);
  }
  const administrator = await getAdministrator();
  if (!administrator) {
    return jsonError("Se requiere una sesión de administrador.", 403);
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
  const uid = "uid" in body ? body.uid : undefined;
  if (typeof uid !== "string" || uid.length === 0 || uid.length > 128) {
    return jsonError("El usuario indicado no es válido.", 400);
  }
  if (uid === administrator.uid) {
    return jsonError("No podés rechazar tu propia cuenta.", 403);
  }

  const auth = getFirebaseAdminAuth();
  let user;
  try {
    user = await auth.getUser(uid);
  } catch (error) {
    if (hasErrorCode(error, "auth/user-not-found")) {
      return jsonError("No se encontró la cuenta indicada.", 404);
    }
    throw error;
  }
  if (user.customClaims?.clinicRole === "admin") {
    return jsonError("No se puede rechazar una cuenta de administrador.", 403);
  }

  const applicationRef = getFirebaseAdminFirestore()
    .collection(applicationsCollection)
    .doc(user.uid);
  const applicationSnapshot = await applicationRef.get();
  if (applicationSnapshot.data()?.status !== "pending") {
    return jsonError("La solicitud ya no está pendiente.", 409);
  }

  await auth.setCustomUserClaims(user.uid, {
    ...user.customClaims,
    clinicRole: "doctor",
    clinicStatus: "rejected",
  });
  await applicationRef.update({
    status: "rejected",
    reviewedAt: FieldValue.serverTimestamp(),
    reviewedBy: administrator.uid,
  });
  await auth.revokeRefreshTokens(user.uid);

  return Response.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
