"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { getMediaDeviceErrorMessage } from "@/lib/consultorio/media-device-error.mjs";
import {
  CalendarDays,
  CalendarPlus,
  Check,
  Clock3,
  FileText,
  History,
  LockKeyhole,
  LogOut,
  MessageCircle,
  ShieldCheck,
  Stethoscope,
  UsersRound,
  Video,
  VideoOff,
  Wifi,
  X,
  type LucideIcon,
} from "lucide-react";

const JitsiMeeting = dynamic(
  () => import("@jitsi/react-sdk").then((module) => module.JitsiMeeting),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-96 items-center justify-center bg-slate-950 p-6 text-center text-sm text-white">
        Cargando la sala de prueba…
      </div>
    ),
  },
);

type Role = "patient" | "doctor";
type DashboardTab = "agenda" | "appointments" | "history";
type RoomStage = "waiting" | "call" | null;
type AppointmentStatus = "pending" | "accepted" | "rejected";
type ClinicProfessional = {
  id: string;
  name: string;
  specialty: string;
  photo: string;
  available: boolean;
};
type ClinicAppointment = {
  id: string;
  patientEmail: string;
  preferredDate: string;
  preferredTime: string;
  consultationType: string;
  status: AppointmentStatus;
};

const demoAppointment = {
  date: "Sala de prueba · sin turno asignado",
  time: "Sin horario asignado",
  professional: "Profesional de ejemplo",
  patient: "Paciente de demostración",
};

const navigation = {
  patient: [
    { id: "agenda", label: "Mi agenda", icon: CalendarDays },
    { id: "appointments", label: "Mis turnos", icon: Clock3 },
    { id: "history", label: "Historial", icon: History },
  ],
  doctor: [
    { id: "agenda", label: "Agenda médica", icon: CalendarDays },
    { id: "appointments", label: "Panel de consulta", icon: Stethoscope },
    { id: "history", label: "Historial", icon: FileText },
  ],
} satisfies Record<
  Role,
  { id: DashboardTab; label: string; icon: LucideIcon }[]
>;

function getJitsiAppId() {
  const appId = process.env.NEXT_PUBLIC_JITSI_APP_ID?.trim();
  return appId || "";
}

function createRoomName() {
  if (typeof window === "undefined" || !window.crypto?.randomUUID) {
    throw new Error("Tu navegador no admite la generación segura de salas.");
  }

  const room = `ghemas-consulta-${window.crypto.randomUUID()}`;
  const appId = getJitsiAppId();
  return appId ? `${appId}/${room}` : room;
}

function getApiError(body: unknown, fallback: string) {
  return typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "string"
    ? body.error
    : fallback;
}

export function VirtualClinicDemo({
  role,
  email,
  professionals,
}: {
  role: Role;
  email: string;
  professionals: ClinicProfessional[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<DashboardTab>("agenda");
  const [room, setRoom] = useState<RoomStage>(null);
  const [roomName, setRoomName] = useState<string | null>(null);
  const [roomError, setRoomError] = useState("");
  const [requestSent, setRequestSent] = useState(false);
  const [requestError, setRequestError] = useState("");
  const [requestBusy, setRequestBusy] = useState(false);
  const [requestRevision, setRequestRevision] = useState(0);
  const [selectedProfessionalId, setSelectedProfessionalId] = useState("");
  const [logoutError, setLogoutError] = useState("");

  async function logout() {
    setLogoutError("");
    try {
      const response = await fetch("/api/auth/session", { method: "DELETE" });
      if (!response.ok) {
        setLogoutError("No se pudo cerrar la sesión. Intentá nuevamente.");
        return;
      }
      router.refresh();
    } catch {
      setLogoutError("No se pudo cerrar la sesión. Revisá tu conexión.");
    }
  }

  function openWaitingRoom() {
    if (!roomName) {
      try {
        setRoomName(createRoomName());
      } catch (error) {
        setRoomError(
          error instanceof Error
            ? error.message
            : "No se pudo crear el código de sala.",
        );
        setRoom("waiting");
        return;
      }
    }
    setRoomError("");
    setRoom("waiting");
  }

  function startConsultation() {
    if (!roomName) {
      try {
        setRoomName(createRoomName());
      } catch (error) {
        setRoomError(
          error instanceof Error
            ? error.message
            : "No se pudo crear el código de sala.",
        );
        return;
      }
    }
    setRoomError("");
    setRoom("call");
  }

  function useRoomCode(code: string) {
    const normalizedCode = code.trim().toLowerCase();
    const validRoomName =
      /^ghemas-consulta-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

    if (!validRoomName.test(normalizedCode)) {
      setRoomError("El código de sala no tiene un formato válido.");
      return;
    }

    setRoomName(normalizedCode);
    setRoomError("");
  }

  function leaveConsultation() {
    setRoom(null);
    setRoomName(null);
  }

  async function submitAppointmentRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selectedProfessional = professionals.find(
      (professional) =>
        professional.id === selectedProfessionalId && professional.available,
    );
    if (!selectedProfessional) {
      setRequestError("Seleccioná un profesional disponible para solicitar el turno.");
      return;
    }
    const form = event.currentTarget;
    const formData = new FormData(form);
    setRequestError("");
    setRequestSent(false);
    setRequestBusy(true);
    try {
      const response = await fetch("/api/clinic/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferredDate: formData.get("preferred-date"),
          preferredTime: formData.get("preferred-time"),
          consultationType: formData.get("consultation-type"),
          professionalId: selectedProfessional.id,
        }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        throw new Error(
          getApiError(result, "No se pudo enviar la solicitud de turno."),
        );
      }
      form.reset();
      setRequestSent(true);
      setRequestRevision((revision) => revision + 1);
    } catch (error) {
      setRequestError(
        error instanceof Error
          ? error.message
          : "No se pudo enviar la solicitud de turno.",
      );
    } finally {
      setRequestBusy(false);
    }
  }

  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-surface shadow-card sm:rounded-4xl">
      <header className="flex flex-col gap-4 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-mint text-brand">
            <Stethoscope className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <p className="font-semibold text-ink">Consultorio Virtual GHEMAS</p>
            <p className="text-xs text-ink-muted">Videollamadas y solicitudes de turnos</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="text-right">
            <p className="text-xs font-semibold text-ink">
              {role === "doctor" ? "Médico" : "Paciente"}
            </p>
            <p className="max-w-56 truncate text-xs text-ink-muted">{email}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-3 py-2 text-sm font-semibold text-ink-muted transition hover:border-brand hover:text-brand"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Cerrar sesión
          </button>
        </div>
      </header>
      {logoutError ? (
        <p role="alert" className="border-b border-rose-200 bg-rose-50 px-6 py-3 text-sm text-rose-800">
          {logoutError}
        </p>
      ) : null}

      <div className="grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav
          aria-label="Secciones del consultorio virtual"
          className="border-b border-line bg-surface-muted p-4 lg:border-b-0 lg:border-r lg:p-5"
        >
          <p className="px-3 pb-3 text-xs font-semibold uppercase tracking-wider text-ink-muted">
            {role === "patient" ? "Espacio del paciente" : "Espacio profesional"}
          </p>
          <div className="grid grid-cols-3 gap-2 lg:grid-cols-1">
            {navigation[role].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-current={tab === id ? "page" : undefined}
                onClick={() => {
                  setTab(id);
                  setRoom(null);
                }}
                className={`flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition sm:text-sm lg:justify-start ${
                  tab === id
                    ? "bg-brand text-white shadow-sm"
                    : "text-ink-muted hover:bg-surface hover:text-brand"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>

          <div className="mt-5 hidden rounded-2xl border border-line bg-surface p-4 lg:block">
            <div className="flex items-center gap-2 text-brand">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <p className="text-xs font-semibold">Datos de prueba</p>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              Tu sesión está autenticada. Los turnos se guardan para que el médico pueda revisarlos.
            </p>
          </div>
        </nav>

        <main className="min-w-0 p-4 sm:p-6 lg:p-8">
          {room === "waiting" ? (
            <WaitingRoom
              role={role}
              roomName={roomName}
              roomError={roomError}
              onUseRoomCode={useRoomCode}
              onEnter={startConsultation}
              onBack={leaveConsultation}
            />
          ) : room === "call" && roomName ? (
            <CallRoom
              role={role}
              roomName={roomName}
              onFinish={leaveConsultation}
            />
          ) : role === "patient" ? (
            <PatientDashboard
              tab={tab}
              requestSent={requestSent}
              requestError={requestError}
              requestBusy={requestBusy}
              requestRevision={requestRevision}
              professionals={professionals}
              selectedProfessionalId={selectedProfessionalId}
              onSelectProfessional={setSelectedProfessionalId}
              onJoin={openWaitingRoom}
              onSchedule={submitAppointmentRequest}
            />
          ) : (
            <DoctorDashboard
              tab={tab}
              requestRevision={requestRevision}
              onJoin={openWaitingRoom}
            />
          )}
        </main>
      </div>

      <div
        role="status"
        className="flex items-start gap-2 border-t border-line bg-mint/60 px-4 py-3 text-xs leading-relaxed text-ink-muted sm:px-6"
      >
        <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
        <p>
          Tu acceso fue verificado por el servidor. La sala usa Jitsi público y
          los turnos solicitados se guardan para revisión del médico. No
          ingreses información clínica sensible en este formulario.
        </p>
      </div>
    </div>
  );
}

function PatientDashboard({
  tab,
  requestSent,
  requestError,
  requestBusy,
  requestRevision,
  professionals,
  selectedProfessionalId,
  onSelectProfessional,
  onJoin,
  onSchedule,
}: {
  tab: DashboardTab;
  requestSent: boolean;
  requestError: string;
  requestBusy: boolean;
  requestRevision: number;
  professionals: ClinicProfessional[];
  selectedProfessionalId: string;
  onSelectProfessional: (professionalId: string) => void;
  onJoin: () => void;
  onSchedule: (event: FormEvent<HTMLFormElement>) => void;
}) {
  if (tab === "history") {
    return (
      <div>
        <DashboardHeading
          eyebrow="Espacio del paciente"
          title="Historial de consultas"
          text="Vista de muestra. No hay consultas ni registros personales guardados."
        />
        <EmptyState
          icon={History}
          title="Tu historial aparecerá aquí"
          text="Cuando exista un sistema clínico seguro, podrás consultar los registros autorizados de tus atenciones."
        />
      </div>
    );
  }

  if (tab === "appointments") {
    return (
      <div>
        <DashboardHeading
          eyebrow="Espacio del paciente"
          title="Mis solicitudes de turno"
          text="Revisá el estado de tus solicitudes. El equipo médico confirmará la disponibilidad."
        />
        <AppointmentRequests role="patient" refreshKey={requestRevision} />
      </div>
    );
  }

  return (
    <div>
      <DashboardHeading
        eyebrow="Espacio del paciente"
        title="Hola, paciente"
        text="Solicitá un turno y seguí desde aquí la respuesta del médico."
      />
      <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(17rem,0.85fr)]">
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
          <h3 className="font-semibold text-ink">Videollamada de prueba</h3>
          <p className="mt-2 text-sm text-ink-muted">
            Esta sala es sólo para probar cámara y micrófono; no corresponde a un turno real.
          </p>
          <button
            type="button"
            onClick={onJoin}
            className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand px-4 py-3 text-sm font-semibold text-brand transition hover:bg-mint"
          >
            <Video className="h-4 w-4" aria-hidden="true" />
            Abrir sala de prueba
          </button>
        </section>
        <ScheduleForm
          requestSent={requestSent}
          requestError={requestError}
          requestBusy={requestBusy}
          professionals={professionals}
          selectedProfessionalId={selectedProfessionalId}
          onSelectProfessional={onSelectProfessional}
          onSubmit={onSchedule}
        />
      </div>
      <section className="mt-6">
        <h3 className="font-semibold text-ink">Estado de tus solicitudes</h3>
        <AppointmentRequests role="patient" refreshKey={requestRevision} />
      </section>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <Metric icon={CalendarDays} label="Turnos" value="Ver mis solicitudes" />
        <Metric icon={History} label="Historial" value="Sin registros" />
        <Metric icon={Wifi} label="Conexión" value="No iniciada" />
      </div>
    </div>
  );
}

function DoctorDashboard({
  tab,
  requestRevision,
  onJoin,
}: {
  tab: DashboardTab;
  requestRevision: number;
  onJoin: () => void;
}) {
  if (tab === "history") {
    return (
      <div>
        <DashboardHeading
          eyebrow="Espacio profesional"
          title="Historial de consultas"
          text="Los registros clínicos sólo deben habilitarse con acceso autenticado y permisos adecuados."
        />
        <EmptyState
          icon={FileText}
          title="Sin registros en esta maqueta"
          text="El historial no se conecta a una base de datos ni representa información de pacientes reales."
        />
      </div>
    );
  }

  return (
    <div>
      <DashboardHeading
        eyebrow="Espacio profesional"
        title={tab === "appointments" ? "Panel de consulta" : "Agenda médica"}
        text="Revisá las solicitudes de turno y confirmá o rechazá cada una."
      />
      <AppointmentRequests role="doctor" refreshKey={requestRevision} />
      <div className="mt-6 grid gap-5 xl:grid-cols-2">
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
          <h3 className="font-semibold text-ink">Videollamada de prueba</h3>
          <p className="mt-2 text-sm text-ink-muted">
            Esta sala sirve para probar dispositivos y no está asociada a un turno confirmado.
          </p>
          <button
            type="button"
            onClick={onJoin}
            className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand px-4 py-3 text-sm font-semibold text-brand transition hover:bg-mint"
          >
            <Video className="h-4 w-4" aria-hidden="true" />
            Abrir sala de prueba
          </button>
        </section>
        <DoctorPatientPanel />
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <Metric icon={UsersRound} label="Pacientes" value="Solicitudes recibidas" />
        <Metric icon={CalendarDays} label="Agenda" value="Turnos por confirmar" />
        <Metric icon={FileText} label="Notas guardadas" value="Ninguna" />
      </div>
    </div>
  );
}

function DashboardHeading({
  eyebrow,
  title,
  text,
}: {
  eyebrow: string;
  title: string;
  text: string;
}) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
        {eyebrow}
      </p>
      <h2 className="mt-2 font-serif text-3xl text-ink sm:text-4xl">{title}</h2>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted sm:text-base">
        {text}
      </p>
    </div>
  );
}

function AppointmentRequests({
  role,
  refreshKey,
}: {
  role: Role;
  refreshKey: number;
}) {
  const [appointments, setAppointments] = useState<ClinicAppointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [feedback, setFeedback] = useState("");

  const fetchAppointments = useCallback(async () => {
    const response = await fetch("/api/clinic/appointments", {
      cache: "no-store",
    });
    const body: unknown = await response.json();
    if (!response.ok) {
      throw new Error(
        getApiError(body, "No se pudieron cargar las solicitudes."),
      );
    }
    if (
      typeof body !== "object" ||
      body === null ||
      !("appointments" in body) ||
      !Array.isArray(body.appointments)
    ) {
      throw new Error("La respuesta de turnos no tiene un formato válido.");
    }
    return body.appointments as ClinicAppointment[];
  }, []);

  const loadAppointments = useCallback(async () => {
    setErrorMessage("");
    try {
      setAppointments(await fetchAppointments());
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "No se pudieron cargar las solicitudes.",
      );
    } finally {
      setLoading(false);
    }
  }, [fetchAppointments]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void fetchAppointments()
        .then((result) => {
          if (active) {
            setAppointments(result);
            setErrorMessage("");
          }
        })
        .catch((error: unknown) => {
          if (active) {
            setErrorMessage(
              error instanceof Error
                ? error.message
                : "No se pudieron cargar las solicitudes.",
            );
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };
    refresh();
    const intervalId = window.setInterval(refresh, 30_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [fetchAppointments, refreshKey]);

  async function resolveAppointment(
    appointmentId: string,
    decision: Extract<AppointmentStatus, "accepted" | "rejected">,
  ) {
    setBusyId(appointmentId);
    setErrorMessage("");
    setFeedback("");
    try {
      const response = await fetch("/api/clinic/appointments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: appointmentId, decision }),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        throw new Error(
          getApiError(body, "No se pudo actualizar la solicitud."),
        );
      }
      setFeedback(
        decision === "accepted"
          ? "Turno aceptado. El paciente verá la confirmación en su agenda."
          : "Solicitud rechazada. El paciente verá el estado actualizado.",
      );
      await loadAppointments();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "No se pudo actualizar la solicitud.",
      );
    } finally {
      setBusyId("");
    }
  }

  const title = role === "doctor" ? "Solicitudes de turnos" : "Mis solicitudes";
  return (
    <section className="mt-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold text-ink">{title}</h3>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void loadAppointments();
          }}
          disabled={loading}
          className="inline-flex min-h-9 items-center gap-2 rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink-muted hover:border-brand hover:text-brand disabled:opacity-60"
        >
          <CalendarDays className="h-4 w-4" aria-hidden="true" />
          Actualizar
        </button>
      </div>
      {errorMessage ? (
        <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
          {errorMessage}
        </p>
      ) : null}
      {feedback ? (
        <p role="status" className="rounded-xl bg-mint p-3 text-sm text-brand-dark">
          {feedback}
        </p>
      ) : null}
      {loading && appointments.length === 0 ? (
        <p className="rounded-xl bg-surface-muted p-4 text-sm text-ink-muted">
          Cargando turnos…
        </p>
      ) : appointments.length === 0 ? (
        <p className="rounded-xl bg-surface-muted p-4 text-sm text-ink-muted">
          {role === "doctor"
            ? "Todavía no hay solicitudes de turno."
            : "Todavía no solicitaste ningún turno."}
        </p>
      ) : (
        appointments.map((appointment) => (
          <article
            key={appointment.id}
            className="rounded-2xl border border-line bg-surface p-4 shadow-card"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-ink">
                  {role === "doctor" ? appointment.patientEmail : consultationTypeLabel(appointment.consultationType)}
                </p>
                {role === "doctor" ? (
                  <p className="mt-1 text-sm text-ink-muted">
                    {consultationTypeLabel(appointment.consultationType)}
                  </p>
                ) : null}
                <p className="mt-2 text-sm text-ink-muted">
                  {formatAppointmentDate(appointment.preferredDate)} ·{" "}
                  {appointment.preferredTime}
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  appointment.status === "accepted"
                    ? "bg-emerald-100 text-emerald-800"
                    : appointment.status === "rejected"
                      ? "bg-rose-100 text-rose-800"
                      : "bg-amber-100 text-amber-800"
                }`}
              >
                {appointmentStatusLabel(appointment.status)}
              </span>
            </div>
            {role === "doctor" && appointment.status === "pending" ? (
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyId === appointment.id}
                  onClick={() =>
                    void resolveAppointment(appointment.id, "accepted")
                  }
                  className="inline-flex min-h-10 items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Aceptar turno
                </button>
                <button
                  type="button"
                  disabled={busyId === appointment.id}
                  onClick={() =>
                    void resolveAppointment(appointment.id, "rejected")
                  }
                  className="inline-flex min-h-10 items-center gap-2 rounded-full border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  Rechazar
                </button>
              </div>
            ) : null}
          </article>
        ))
      )}
    </section>
  );
}

function consultationTypeLabel(type: string) {
  const labels: Record<string, string> = {
    primera: "Primera consulta",
    seguimiento: "Consulta de seguimiento",
    estudios: "Revisión de estudios",
  };
  return labels[type] ?? "Consulta";
}

function appointmentStatusLabel(status: AppointmentStatus) {
  const labels: Record<AppointmentStatus, string> = {
    pending: "Pendiente",
    accepted: "Aceptado",
    rejected: "Rechazado",
  };
  return labels[status];
}

function formatAppointmentDate(date: string) {
  const parsedDate = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(parsedDate.getTime())
    ? date
    : new Intl.DateTimeFormat("es-AR", {
        dateStyle: "long",
        timeZone: "UTC",
      }).format(parsedDate);
}

function ScheduleForm({
  requestSent,
  requestError,
  requestBusy,
  professionals,
  selectedProfessionalId,
  onSelectProfessional,
  onSubmit,
}: {
  requestSent: boolean;
  requestError: string;
  requestBusy: boolean;
  professionals: ClinicProfessional[];
  selectedProfessionalId: string;
  onSelectProfessional: (professionalId: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const hasAvailableProfessionals = professionals.some(
    (professional) => professional.available,
  );
  const canSubmit =
    hasAvailableProfessionals &&
    professionals.some(
      (professional) =>
        professional.id === selectedProfessionalId && professional.available,
    );

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
      <h3 className="flex items-center gap-2 font-semibold text-ink">
        <CalendarPlus className="h-5 w-5 text-brand" aria-hidden="true" />
        Solicitar un turno
      </h3>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">
        Elegí un profesional y luego indicá la fecha y el horario que preferís.
        La solicitud aparecerá en su agenda para que pueda revisarla.
      </p>
      <fieldset className="mt-4">
        <legend className="mb-2 text-sm font-medium text-ink">
          Profesionales
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {professionals.map((professional) => {
            const selected = selectedProfessionalId === professional.id;
            return (
              <button
                key={professional.id}
                type="button"
                disabled={!professional.available}
                aria-pressed={selected}
                onClick={() => onSelectProfessional(professional.id)}
                className={`overflow-hidden rounded-xl border text-left transition ${
                  selected
                    ? "border-brand ring-2 ring-brand/20"
                    : "border-line"
                } ${
                  professional.available
                    ? "hover:border-brand"
                    : "cursor-not-allowed opacity-55 grayscale"
                }`}
              >
                <div className="relative aspect-[4/3] bg-surface-muted">
                  <Image
                    src={professional.photo}
                    alt={`Fotografía de ${professional.name}`}
                    fill
                    unoptimized
                    sizes="(max-width: 640px) 100vw, 320px"
                    className="object-cover object-top"
                  />
                </div>
                <span className="block p-3">
                  <span className="block font-semibold text-ink">
                    {professional.name}
                  </span>
                  <span className="mt-1 block text-sm text-ink-muted">
                    {professional.specialty}
                  </span>
                  <span className="mt-2 block text-xs font-semibold text-ink-muted">
                    {professional.available
                      ? "Disponible para solicitar turnos"
                      : "Cuenta médica pendiente"}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {!hasAvailableProfessionals ? (
          <p className="mt-3 rounded-xl bg-surface-muted p-3 text-sm text-ink-muted">
            Podrás elegir un profesional y solicitar tu turno cuando su cuenta
            médica esté vinculada al consultorio virtual.
          </p>
        ) : null}
      </fieldset>
      <form className="mt-4 space-y-3" onSubmit={onSubmit}>
        <label className="block text-sm font-medium text-ink" htmlFor="demo-date">
          Fecha preferida
        </label>
        <input
          id="demo-date"
          name="preferred-date"
          type="date"
          disabled={!canSubmit}
          className="min-h-11 w-full rounded-xl border border-line px-3 text-sm"
          required
        />
        <label className="block text-sm font-medium text-ink" htmlFor="demo-time">
          Horario preferido
        </label>
        <input
          id="demo-time"
          name="preferred-time"
          type="time"
          disabled={!canSubmit}
          className="min-h-11 w-full rounded-xl border border-line px-3 text-sm"
          required
        />
        <label className="block text-sm font-medium text-ink" htmlFor="demo-reason">
          Tipo de consulta
        </label>
        <select
          id="demo-reason"
          name="consultation-type"
          defaultValue="seguimiento"
          disabled={!canSubmit}
          className="min-h-11 w-full rounded-xl border border-line px-3 text-sm"
        >
          <option value="primera">Primera consulta</option>
          <option value="seguimiento">Seguimiento</option>
          <option value="estudios">Revisión de estudios</option>
        </select>
        <button
          type="submit"
          disabled={requestBusy || !canSubmit}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand px-4 py-3 text-sm font-semibold text-brand transition hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
        >
          <CalendarPlus className="h-4 w-4" aria-hidden="true" />
          {requestBusy ? "Enviando solicitud…" : "Enviar solicitud"}
        </button>
      </form>
      {requestSent ? (
        <p role="status" className="mt-3 rounded-xl bg-mint p-3 text-sm text-brand-dark">
          Solicitud enviada. El turno queda pendiente hasta que el médico la revise.
        </p>
      ) : null}
      {requestError ? (
        <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
          {requestError}
        </p>
      ) : (
        <p className="mt-3 text-xs leading-relaxed text-ink-muted">
          No ingreses información clínica sensible. El médico confirmará o rechazará la solicitud.
        </p>
      )}
    </section>
  );
}

function DoctorPatientPanel() {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-semibold text-ink">
          <FileText className="h-5 w-5 text-brand" aria-hidden="true" />
          Ficha de demostración
        </h3>
        <span className="text-[0.65rem] font-semibold uppercase tracking-wider text-brand">
          Sin datos reales
        </span>
      </div>
      <dl className="mt-4 space-y-3 text-sm">
        {[
          ["Paciente", "Paciente de demostración"],
          ["Motivo", "Consulta de ejemplo"],
          ["Antecedentes", "No hay información clínica real"],
          ["Notas", "Se habilitarían en un sistema protegido"],
          ["Indicaciones", "No se generan recomendaciones clínicas"],
          ["Registro", "No se almacena esta consulta"],
        ].map(([label, value]) => (
          <div key={label} className="border-b border-line pb-3 last:border-0 last:pb-0">
            <dt className="text-xs font-medium text-ink-muted">{label}</dt>
            <dd className="mt-1 text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function WaitingRoom({
  role,
  roomName,
  roomError,
  onUseRoomCode,
  onEnter,
  onBack,
}: {
  role: Role;
  roomName: string | null;
  roomError: string;
  onUseRoomCode: (code: string) => void;
  onEnter: () => void;
  onBack: () => void;
}) {
  const [roomCodeInput, setRoomCodeInput] = useState("");
  const [publicRoomConfirmed, setPublicRoomConfirmed] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState("");

  async function copyRoomCode() {
    if (!roomName || !navigator.clipboard) {
      setCopyFeedback("No se pudo copiar. Seleccioná el código para copiarlo.");
      return;
    }

    try {
      await navigator.clipboard.writeText(roomName);
      setCopyFeedback("Código copiado. Compartilo sólo con el otro participante.");
    } catch {
      setCopyFeedback("No se pudo copiar. Seleccioná el código para copiarlo.");
    }
  }

  return (
    <div>
      <DashboardHeading
        eyebrow="Sala de espera virtual"
        title="Prepará tu consulta"
        text="Comprobá tus dispositivos y confirmá la sala antes de conectarte."
      />
      <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(17rem,0.9fr)]">
        <section className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-mint text-brand">
              <Clock3 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-semibold text-ink">Videollamada de prueba</h3>
              <p className="text-sm text-ink-muted">{demoAppointment.date}</p>
            </div>
          </div>
          <div className="mt-5 rounded-xl bg-surface-muted p-4 text-sm">
            <p className="text-ink-muted">
              {role === "doctor" ? "Paciente" : "Profesional"}
            </p>
            <p className="mt-1 font-semibold text-ink">
              {role === "doctor"
                ? demoAppointment.patient
                : demoAppointment.professional}
            </p>
            <p className="mt-3 text-ink-muted">Hora de prueba</p>
            <p className="mt-1 font-semibold text-ink">{demoAppointment.time}</p>
          </div>
          <MediaDeviceCheck />
          <div className="mt-5 space-y-3 rounded-xl border border-line p-4">
            <div>
              <p className="text-sm font-semibold text-ink">Código de sala de prueba</p>
              {roomName ? (
                <code className="mt-2 block select-all break-all rounded-lg bg-surface-muted p-3 text-xs text-ink">
                  {roomName}
                </code>
              ) : (
                <p className="mt-2 text-sm text-ink-muted">
                  No se pudo crear un código de sala.
                </p>
              )}
              <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                Podés compartir el código con el segundo participante para que
                se una a esta misma sala de prueba.
              </p>
            </div>
            {roomName ? (
              <button
                type="button"
                onClick={copyRoomCode}
                className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-brand transition hover:bg-mint"
              >
                Copiar código
              </button>
            ) : null}
            {copyFeedback ? (
              <p role="status" className="text-xs text-ink-muted">
                {copyFeedback}
              </p>
            ) : null}
            <form
              className="space-y-2 border-t border-line pt-3"
              onSubmit={(event) => {
                event.preventDefault();
                onUseRoomCode(roomCodeInput);
              }}
            >
              <label
                className="block text-xs font-semibold text-ink"
                htmlFor="demo-room-code"
              >
                ¿Tenés el código de otro participante?
              </label>
              <input
                id="demo-room-code"
                autoComplete="off"
                value={roomCodeInput}
                onChange={(event) => setRoomCodeInput(event.currentTarget.value)}
                placeholder="ghemas-consulta-..."
                className="min-h-10 w-full rounded-lg border border-line px-3 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink-muted transition hover:border-brand hover:text-brand"
              >
                Usar este código
              </button>
            </form>
            {roomError ? (
              <p role="alert" className="text-sm text-rose-700">
                {roomError}
              </p>
            ) : null}
          </div>
          <label className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">
            <input
              type="checkbox"
              checked={publicRoomConfirmed}
              onChange={(event) =>
                setPublicRoomConfirmed(event.currentTarget.checked)
              }
              className="mt-0.5 h-4 w-4 accent-amber-700"
            />
            <span>
              Entiendo que esta prueba usa Jitsi público. No ingresaré nombres
              reales, diagnósticos, estudios ni otra información clínica.
            </span>
          </label>
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onEnter}
              disabled={!publicRoomConfirmed || !roomName}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-3 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Video className="h-4 w-4" aria-hidden="true" />
              Entrar a Jitsi (prueba)
            </button>
            <button
              type="button"
              onClick={onBack}
              className="min-h-11 rounded-xl border border-line px-4 py-3 text-sm font-semibold text-ink-muted transition hover:border-brand hover:text-brand"
            >
              Volver
            </button>
          </div>
        </section>
        <section className="rounded-2xl border border-line bg-surface-muted p-5">
          <h3 className="flex items-center gap-2 font-semibold text-ink">
            <Wifi className="h-5 w-5 text-brand" aria-hidden="true" />
            Estado de la sala
          </h3>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            Al continuar, tu navegador se conectará a meet.jit.si. La sala usa
            un nombre aleatorio, pero cualquiera que conozca el código puede
            intentar ingresar.
          </p>
          <p className="mt-4 rounded-xl border border-line bg-surface p-3 text-xs leading-relaxed text-ink-muted">
            La comprobación previa no transmite ni almacena tu vista. Jitsi
            pedirá permisos de cámara y micrófono por separado al ingresar.
          </p>
        </section>
      </div>
    </div>
  );
}

function MediaDeviceCheck() {
  const [status, setStatus] = useState<"idle" | "checking" | "ready" | "error">(
    "idle",
  );
  const [errorMessage, setErrorMessage] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (status === "ready" && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [status]);

  async function checkDevices() {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setErrorMessage("");
    setStatus("checking");

    if (window.isSecureContext === false) {
      setErrorMessage(
        `La comprobación requiere una conexión segura. Abrí este sitio con HTTPS (${window.location.host}) o usá localhost durante el desarrollo.`,
      );
      setStatus("error");
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMessage(
        "Este navegador no permite comprobar dispositivos. Usá un navegador compatible y una conexión segura (HTTPS).",
      );
      setStatus("error");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: true,
      });

      if (requestId !== requestIdRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      setStatus("ready");
    } catch (error) {
      if (requestId !== requestIdRef.current) {
        return;
      }

      setErrorMessage(
        getMediaDeviceErrorMessage(
          error instanceof DOMException ? error.name : "",
          window.location.host,
        ),
      );
      setStatus("error");
    }
  }

  function stopCheck() {
    requestIdRef.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setErrorMessage("");
    setStatus("idle");
  }

  return (
    <div className="mt-5 space-y-3">
      <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-950">
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          aria-label="Vista previa local de cámara"
          className={`h-full w-full object-cover ${status === "ready" ? "" : "hidden"}`}
        />
        {status !== "ready" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center text-sm text-white/80">
            <VideoOff className="h-7 w-7" aria-hidden="true" />
            <span>La vista previa se activa sólo cuando pulses “Probar dispositivos”.</span>
          </div>
        ) : null}
      </div>
      <p className="text-xs leading-relaxed text-ink-muted" aria-live="polite">
        {status === "checking"
          ? "Esperando permiso del navegador..."
          : status === "ready"
            ? "Cámara y micrófono disponibles. La vista previa es local."
            : "El navegador pedirá permiso al iniciar la prueba."}
      </p>
      {errorMessage ? (
        <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
          {errorMessage}
        </p>
      ) : null}
      <button
        type="button"
        onClick={status === "ready" ? stopCheck : checkDevices}
        disabled={status === "checking"}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand px-4 py-3 text-sm font-semibold text-brand transition hover:bg-mint disabled:cursor-wait disabled:opacity-60"
      >
        {status === "checking"
          ? "Esperando permiso..."
          : status === "ready"
            ? "Detener prueba"
            : "Probar cámara y micrófono"}
      </button>
    </div>
  );
}

function CallRoom({
  role,
  roomName,
  onFinish,
}: {
  role: Role;
  roomName: string;
  onFinish: () => void;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <DashboardHeading
          eyebrow="Videollamada"
          title="Sala de consulta"
          text="La videollamada se ejecuta en Jitsi. Usá los controles de la sala para gestionar cámara, micrófono y pantalla."
        />
        <span className="inline-flex items-center gap-2 rounded-full bg-mint px-3 py-2 text-xs font-semibold text-brand-dark">
          <span className="h-2 w-2 rounded-full bg-brand" />
          Jitsi público · sala de prueba
        </span>
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(17rem,0.7fr)]">
        <section className="overflow-hidden rounded-2xl border border-line bg-slate-950">
          <JitsiCall roomName={roomName} role={role} onLeave={onFinish} />
          <p className="border-t border-white/10 px-4 py-3 text-xs leading-relaxed text-white/75">
            Si us?s el servidor p?blico de Jitsi, las reuniones pueden tener
            l?mite de tiempo. Para consultas sin corte, configur?{" "}
            <code className="text-white">NEXT_PUBLIC_JITSI_DOMAIN</code> con un
            Jitsi propio (recomendado para el consultorio).
          </p>
        </section>

        <aside className="space-y-4">
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <h3 className="font-semibold text-amber-950">Código para invitar</h3>
            <code className="mt-2 block select-all break-all rounded-lg bg-white/70 p-3 text-xs text-amber-950">
              {roomName}
            </code>
            <p className="mt-2 text-xs leading-relaxed text-amber-950">
              Compartilo sólo con el otro participante. Cualquiera que tenga el
              código puede intentar entrar; no uses datos clínicos reales.
            </p>
          </section>
          <section className="rounded-2xl border border-line bg-surface p-4">
            <h3 className="flex items-center gap-2 font-semibold text-ink">
              <Wifi className="h-5 w-5 text-brand" aria-hidden="true" />
              Conexión
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              La sala está lista para conectarse. Si tu navegador vuelve a
              solicitar permisos, autorizalos dentro de Jitsi.
            </p>
            <button
              type="button"
              onClick={onFinish}
              className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl border border-rose-200 px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
            >
              Salir de la consulta
            </button>
          </section>
          {role === "doctor" ? (
            <DoctorPatientPanel />
          ) : (
            <section className="rounded-2xl border border-line bg-surface p-4">
              <h3 className="flex items-center gap-2 font-semibold text-ink">
                <MessageCircle className="h-5 w-5 text-brand" aria-hidden="true" />
                Información de la consulta
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                No compartas estudios, diagnósticos ni otros datos clínicos en
                una sala pública. Tu cuenta está autenticada, pero Jitsi no
                forma parte de este inicio de sesión.
              </p>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function JitsiCall({
  roomName,
  role,
  onLeave,
}: {
  roomName: string;
  role: Role;
  onLeave: () => void;
}) {
  const apiRef = useRef<{ dispose: () => void } | null>(null);

  useEffect(() => {
    return () => {
      apiRef.current?.dispose();
    };
  }, []);

  return (
    <JitsiMeeting
      domain={process.env.NEXT_PUBLIC_JITSI_DOMAIN ?? "meet.jit.si"}
      roomName={roomName}
      lang="es"
      userInfo={{
        displayName: role === "doctor" ? "Profesional GHEMAS" : "Paciente",
        email: "",
      }}
      configOverwrite={{
        disableDeepLinking: true,
        prejoinConfig: { enabled: true },
        // Avoid lobby/moderator dead-ends on self-hosted instances.
        enableLobby: false,
      }}
      interfaceConfigOverwrite={{
        MOBILE_APP_PROMO: false,
      }}
      onApiReady={(api) => {
        apiRef.current = api;
      }}
      onReadyToClose={onLeave}
      getIFrameRef={(parentNode) => {
        parentNode.style.height = "min(70vh, 48rem)";
        parentNode.style.width = "100%";

        window.requestAnimationFrame(() => {
          const iframe = parentNode.querySelector("iframe");
          if (iframe) {
            iframe.allow =
              "camera *; microphone *; fullscreen *; display-capture *";
            iframe.allowFullscreen = true;
          }
        });
      }}
    />
  );
}

function Metric({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center gap-2 text-brand">
        <Icon className="h-4 w-4" aria-hidden="true" />
        <p className="text-xs font-medium text-ink-muted">{label}</p>
      </div>
      <p className="mt-2 text-sm font-semibold text-ink">{value}</p>
    </div>
  );
}

function EmptyState({
  icon: Icon,
  title,
  text,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
}) {
  return (
    <div className="mt-6 rounded-2xl border border-dashed border-line bg-surface-muted px-5 py-10 text-center">
      <Icon className="mx-auto h-8 w-8 text-brand" aria-hidden="true" />
      <h3 className="mt-3 font-semibold text-ink">{title}</h3>
      <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-ink-muted">
        {text}
      </p>
    </div>
  );
}
