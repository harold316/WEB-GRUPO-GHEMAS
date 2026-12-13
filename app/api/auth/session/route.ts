import { NextResponse } from "next/server";
import {
  getFirebaseAdminAuth,
  isFirebaseAdminConfigured,
} from "@/lib/firebase/admin";
import { hasSameOrigin, jsonError } from "@/lib/firebase/http";

export const runtime = "nodejs";

const sessionCookieName = "ghemas_session";
const sessionDurationMs = 5 * 24 * 60 * 60 * 1000;

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) {
    return jsonError("Solicitud no permitida.", 403);
  }
  if (!isFirebaseAdminConfigured()) {
    return jsonError(
      "La autenticación de Firebase aún no está configurada.",
      503,
    );
  }

  let idToken: unknown;
  try {
    const body: unknown = await request.json();
    idToken =
      typeof body === "object" && body !== null && "idToken" in body
        ? body.idToken
        : undefined;
  } catch {
    return jsonError("El cuerpo de la solicitud no es válido.", 400);
  }

  if (typeof idToken !== "string" || idToken.length === 0 || idToken.length > 10_000) {
    return jsonError("La credencial no es válida.", 400);
  }

  const auth = getFirebaseAdminAuth();
  let decodedToken;
  try {
    decodedToken = await auth.verifyIdToken(idToken, true);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof error.code === "string" &&
      error.code.startsWith("auth/")
    ) {
      return jsonError("La sesión de Firebase no es válida.", 401);
    }
    throw error;
  }

  if (!decodedToken.email || !decodedToken.email_verified) {
    return jsonError("Verificá tu correo electrónico antes de ingresar.", 403);
  }
  if (decodedToken.auth_time < Math.floor(Date.now() / 1000) - 5 * 60) {
    return jsonError(
      "Por seguridad, iniciá sesión nuevamente para continuar.",
      401,
    );
  }
  if (decodedToken.clinicRole === "doctor") {
    if (decodedToken.clinicStatus === "pending") {
      return jsonError(
        "Tu solicitud para acceder como médico está pendiente de aprobación administrativa.",
        403,
      );
    }
    if (decodedToken.clinicStatus === "rejected") {
      return jsonError(
        "Tu solicitud médica no fue aprobada. Contactá al administrador.",
        403,
      );
    }
    if (
      decodedToken.clinicStatus !== undefined &&
      decodedToken.clinicStatus !== "approved"
    ) {
      return jsonError("El estado de esta cuenta no es válido.", 403);
    }
  } else if (
    decodedToken.clinicRole !== undefined &&
    decodedToken.clinicRole !== "patient" &&
    decodedToken.clinicRole !== "admin"
  ) {
    return jsonError("El rol de esta cuenta no es válido.", 403);
  }

  const sessionCookie = await auth.createSessionCookie(idToken, {
    expiresIn: sessionDurationMs,
  });
  const response = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
  response.cookies.set(sessionCookieName, sessionCookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: sessionDurationMs / 1000,
  });
  return response;
}

export async function DELETE(request: Request) {
  if (!hasSameOrigin(request)) {
    return jsonError("Solicitud no permitida.", 403);
  }

  const response = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
  response.cookies.set(sessionCookieName, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
