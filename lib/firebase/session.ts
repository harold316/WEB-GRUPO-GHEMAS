import { getFirebaseAdminAuth } from "@/lib/firebase/admin";

export type ClinicRole = "patient" | "doctor" | "admin";

export type ClinicUser = {
  uid: string;
  email: string;
  role: ClinicRole;
};

const invalidSessionCodes = new Set([
  "auth/argument-error",
  "auth/invalid-session-cookie",
  "auth/session-cookie-expired",
  "auth/session-cookie-revoked",
  "auth/user-disabled",
  "auth/user-not-found",
]);

function isInvalidSessionError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    invalidSessionCodes.has(error.code)
  );
}

export async function getClinicUser(
  sessionCookie: string | undefined,
): Promise<ClinicUser | null> {
  if (!sessionCookie) return null;

  try {
    const decoded = await getFirebaseAdminAuth().verifySessionCookie(
      sessionCookie,
      true,
    );
    if (!decoded.email || !decoded.email_verified) return null;

    let role: ClinicRole;
    if (decoded.clinicRole === "admin") {
      role = "admin";
    } else if (decoded.clinicRole === "doctor") {
      if (
        decoded.clinicStatus === "pending" ||
        decoded.clinicStatus === "rejected" ||
        (decoded.clinicStatus !== undefined &&
          decoded.clinicStatus !== "approved")
      ) {
        return null;
      }
      role = "doctor";
    } else if (
      decoded.clinicRole === undefined ||
      decoded.clinicRole === "patient"
    ) {
      role = "patient";
    } else {
      return null;
    }

    return { uid: decoded.uid, email: decoded.email, role };
  } catch (error) {
    if (isInvalidSessionError(error)) return null;
    throw error;
  }
}
