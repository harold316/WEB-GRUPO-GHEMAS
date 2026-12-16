import { cookies } from "next/headers";
import { FieldValue } from "firebase-admin/firestore";
import {
  getFirebaseAdminFirestore,
  isFirebaseAdminConfigured,
} from "@/lib/firebase/admin";
import { hasSameOrigin, jsonError } from "@/lib/firebase/http";
import { getClinicUser } from "@/lib/firebase/session";

export const runtime = "nodejs";

const sessionCookieName = "ghemas_session";
const appointmentsCollection = "clinicAppointments";
const validConsultationTypes = new Set([
  "primera",
  "seguimiento",
  "estudios",
]);
const validDecisions = new Set(["accepted", "rejected"]);

type AppointmentRecord = {
  id: string;
  patientEmail: string;
  preferredDate: string;
  preferredTime: string;
  consultationType: string;
  status: "pending" | "accepted" | "rejected";
};

async function getClinicSession() {
  const cookieStore = await cookies();
  return getClinicUser(cookieStore.get(sessionCookieName)?.value);
}

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    return false;
  }
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
  return value >= today;
}

function serializeAppointment(
  id: string,
  data: FirebaseFirestore.DocumentData,
): AppointmentRecord | null {
  if (
    typeof data.patientUid !== "string" ||
    typeof data.patientEmail !== "string" ||
    typeof data.preferredDate !== "string" ||
    typeof data.preferredTime !== "string" ||
    typeof data.consultationType !== "string" ||
    (data.status !== "pending" &&
      data.status !== "accepted" &&
      data.status !== "rejected")
  ) {
    return null;
  }
  return {
    id,
    patientEmail: data.patientEmail,
    preferredDate: data.preferredDate,
    preferredTime: data.preferredTime,
    consultationType: data.consultationType,
    status: data.status,
  };
}

export async function GET() {
  if (!isFirebaseAdminConfigured()) {
    return jsonError("La autenticación de Firebase aún no está configurada.", 503);
  }
  const clinicUser = await getClinicSession();
  if (!clinicUser) {
    return jsonError("Se requiere una sesión válida.", 401);
  }
  if (clinicUser.role !== "patient" && clinicUser.role !== "doctor") {
    return jsonError("No tenés permiso para consultar estos turnos.", 403);
  }

  try {
    const appointments = getFirebaseAdminFirestore().collection(
      appointmentsCollection,
    );
    const snapshots =
      clinicUser.role === "patient"
        ? [
            await appointments
              .where("patientUid", "==", clinicUser.uid)
              .limit(100)
              .get(),
          ]
        : await Promise.all([
            appointments.where("status", "==", "pending").limit(100).get(),
            appointments.where("reviewedBy", "==", clinicUser.uid).limit(100).get(),
          ]);

    const records = new Map<string, AppointmentRecord>();
    for (const snapshot of snapshots) {
      for (const document of snapshot.docs) {
        const record = serializeAppointment(document.id, document.data());
        if (record) records.set(record.id, record);
      }
    }

    return Response.json(
      {
        appointments: [...records.values()].sort((left, right) =>
          `${left.preferredDate}T${left.preferredTime}`.localeCompare(
            `${right.preferredDate}T${right.preferredTime}`,
          ),
        ),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[clinic-appointments] Failed to load appointments.", error);
    return jsonError("No se pudieron cargar los turnos. Intentá nuevamente.", 500);
  }
}

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) {
    return jsonError("Solicitud no permitida.", 403);
  }
  if (!isFirebaseAdminConfigured()) {
    return jsonError("La autenticación de Firebase aún no está configurada.", 503);
  }
  const clinicUser = await getClinicSession();
  if (!clinicUser) {
    return jsonError("Se requiere una sesión válida.", 401);
  }
  if (clinicUser.role !== "patient") {
    return jsonError("Sólo los pacientes pueden solicitar turnos.", 403);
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

  const preferredDate =
    "preferredDate" in body && typeof body.preferredDate === "string"
      ? body.preferredDate
      : "";
  const preferredTime =
    "preferredTime" in body && typeof body.preferredTime === "string"
      ? body.preferredTime
      : "";
  const consultationType =
    "consultationType" in body && typeof body.consultationType === "string"
      ? body.consultationType
      : "";
  if (!isValidDate(preferredDate)) {
    return jsonError("Elegí una fecha válida que no haya pasado.", 400);
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(preferredTime)) {
    return jsonError("Elegí un horario válido.", 400);
  }
  if (!validConsultationTypes.has(consultationType)) {
    return jsonError("El tipo de consulta no es válido.", 400);
  }
  if (!clinicUser.email) {
    return jsonError("La cuenta necesita un correo electrónico verificado.", 400);
  }

  try {
    const appointment = await getFirebaseAdminFirestore()
      .collection(appointmentsCollection)
      .add({
        patientUid: clinicUser.uid,
        patientEmail: clinicUser.email,
        preferredDate,
        preferredTime,
        consultationType,
        status: "pending",
        createdAt: FieldValue.serverTimestamp(),
        reviewedAt: null,
        reviewedBy: null,
      });

    return Response.json(
      { ok: true, id: appointment.id },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[clinic-appointments] Failed to create appointment.", error);
    return jsonError("No se pudo guardar la solicitud. Intentá nuevamente.", 500);
  }
}

export async function PATCH(request: Request) {
  if (!hasSameOrigin(request)) {
    return jsonError("Solicitud no permitida.", 403);
  }
  if (!isFirebaseAdminConfigured()) {
    return jsonError("La autenticación de Firebase aún no está configurada.", 503);
  }
  const clinicUser = await getClinicSession();
  if (!clinicUser) {
    return jsonError("Se requiere una sesión válida.", 401);
  }
  if (clinicUser.role !== "doctor") {
    return jsonError("Sólo un médico puede resolver solicitudes de turnos.", 403);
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
  const id = "id" in body ? body.id : undefined;
  const decision = "decision" in body ? body.decision : undefined;
  if (
    typeof id !== "string" ||
    id.length === 0 ||
    id.length > 128 ||
    typeof decision !== "string" ||
    !validDecisions.has(decision)
  ) {
    return jsonError("La solicitud o la decisión no son válidas.", 400);
  }

  try {
    const appointmentRef = getFirebaseAdminFirestore()
      .collection(appointmentsCollection)
      .doc(id);
    const updated = await getFirebaseAdminFirestore().runTransaction(
      async (transaction) => {
        const appointment = await transaction.get(appointmentRef);
        if (!appointment.exists) return "not-found";
        if (appointment.data()?.status !== "pending") return "already-reviewed";
        transaction.update(appointmentRef, {
          status: decision,
          reviewedAt: FieldValue.serverTimestamp(),
          reviewedBy: clinicUser.uid,
        });
        return "updated";
      },
    );

    if (updated === "not-found") {
      return jsonError("No se encontró la solicitud.", 404);
    }
    if (updated === "already-reviewed") {
      return jsonError("Esta solicitud ya fue resuelta por otro médico.", 409);
    }
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[clinic-appointments] Failed to update appointment.", error);
    return jsonError("No se pudo actualizar la solicitud. Intentá nuevamente.", 500);
  }
}
