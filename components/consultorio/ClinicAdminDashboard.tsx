"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, LogOut, RefreshCw, ShieldCheck, UserRound, X } from "lucide-react";

type ManagedRole = "patient" | "doctor" | "admin" | "unknown";

type ClinicUserRecord = {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  disabled: boolean;
  role: ManagedRole;
  clinicStatus: string | null;
  createdAt: string;
};

type DoctorApplication = {
  uid: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  licenseNumber: string;
  photoDataUrl?: string;
  createdAt: string | null;
};

type AdminResponse = {
  users: ClinicUserRecord[];
  doctorApplications: DoctorApplication[];
  nextPageToken: string | null;
  error?: string;
};

function getErrorMessage(body: unknown, fallback: string) {
  return typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "string"
    ? body.error
    : fallback;
}

export function ClinicAdminDashboard({ email }: { email: string }) {
  const router = useRouter();
  const [users, setUsers] = useState<ClinicUserRecord[]>([]);
  const [applications, setApplications] = useState<DoctorApplication[]>([]);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, ManagedRole>>({});
  const [pageToken, setPageToken] = useState<string | null>(null);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyUid, setBusyUid] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [feedback, setFeedback] = useState("");

  const loadUsers = useCallback(async (token: string | null = null) => {
    try {
      const url = new URL("/api/admin/clinic-users", window.location.origin);
      if (token) url.searchParams.set("pageToken", token);
      const response = await fetch(url, { cache: "no-store" });
      const body: unknown = await response.json();
      if (!response.ok) {
        throw new Error(
          getErrorMessage(body, "No se pudo cargar la administración de usuarios."),
        );
      }
      const data = body as AdminResponse;
      setErrorMessage("");
      setUsers(data.users);
      setApplications(data.doctorApplications);
      setRoleDrafts(
        Object.fromEntries(data.users.map((user) => [user.uid, user.role])),
      );
      setPageToken(token);
      setNextPageToken(data.nextPageToken);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "No se pudo cargar la administración de usuarios.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/clinic-users", { cache: "no-store" })
      .then(async (response) => {
        const body: unknown = await response.json();
        if (!response.ok) {
          throw new Error(
            getErrorMessage(body, "No se pudo cargar la administración de usuarios."),
          );
        }
        return body as AdminResponse;
      })
      .then((data) => {
        if (!active) return;
        setUsers(data.users);
        setApplications(data.doctorApplications);
        setRoleDrafts(
          Object.fromEntries(data.users.map((user) => [user.uid, user.role])),
        );
        setNextPageToken(data.nextPageToken);
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "No se pudo cargar la administración de usuarios.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function sendAdminAction(
    uid: string,
    method: "PATCH" | "POST",
    body: { role: "doctor" | "patient" } | Record<string, never>,
    successMessage: string,
  ) {
    setBusyUid(uid);
    setErrorMessage("");
    setFeedback("");
    try {
      const response = await fetch("/api/admin/clinic-users", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid, ...body }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        throw new Error(getErrorMessage(result, "No se pudo completar la acción."));
      }
      setFeedback(successMessage);
      await loadUsers(pageToken);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "No se pudo completar la acción.",
      );
    } finally {
      setBusyUid("");
    }
  }

  async function logout() {
    setErrorMessage("");
    try {
      const response = await fetch("/api/auth/session", { method: "DELETE" });
      if (!response.ok) {
        setErrorMessage("No se pudo cerrar la sesión. Intentá nuevamente.");
        return;
      }
      router.refresh();
    } catch {
      setErrorMessage("No se pudo cerrar la sesión. Revisá tu conexión.");
    }
  }

  const pendingUids = new Set(applications.map((application) => application.uid));

  return (
    <section className="overflow-hidden rounded-3xl border border-line bg-surface shadow-card sm:rounded-4xl">
      <header className="flex flex-col gap-4 border-b border-line px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-7">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-mint text-brand">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <p className="font-semibold text-ink">Administración del consultorio</p>
            <p className="text-xs text-ink-muted">{email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="inline-flex min-h-10 items-center gap-2 self-start rounded-full border border-line px-3 py-2 text-sm font-semibold text-ink-muted transition hover:border-brand hover:text-brand sm:self-auto"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Cerrar sesión
        </button>
      </header>

      <div className="space-y-8 p-5 sm:p-7">
        <section>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
                Aprobación de médicos
              </p>
              <h2 className="mt-2 font-serif text-2xl text-ink sm:text-3xl">
                Solicitudes pendientes
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setErrorMessage("");
                void loadUsers(pageToken);
              }}
              disabled={loading}
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-3 py-2 text-sm font-semibold text-ink-muted hover:border-brand hover:text-brand disabled:opacity-60"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Actualizar
            </button>
          </div>

          {applications.length === 0 && !loading ? (
            <p className="mt-4 rounded-2xl bg-surface-muted p-4 text-sm text-ink-muted">
              No hay solicitudes médicas pendientes.
            </p>
          ) : (
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              {applications.map((application) => (
                <article
                  key={application.uid}
                  className="rounded-2xl border border-line bg-surface p-4"
                >
                  <div className="flex items-start gap-3">
                    {application.photoDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- data URL preview from Firestore
                      <img
                        src={application.photoDataUrl}
                        alt={`Foto de ${application.fullName || "profesional"}`}
                        className="h-14 w-14 shrink-0 rounded-xl border border-line object-cover"
                      />
                    ) : (
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mint text-brand">
                        <UserRound className="h-5 w-5" aria-hidden="true" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold text-ink">{application.fullName}</h3>
                      <p className="mt-1 break-all text-sm text-ink-muted">
                        {application.email}
                      </p>
                      <p className="mt-2 text-sm text-ink">
                        Matrícula: {application.licenseNumber}
                      </p>
                      <p className="mt-1 text-xs text-ink-muted">
                        {application.emailVerified
                          ? "Correo verificado"
                          : "Debe verificar el correo antes de aprobarse"}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={
                        busyUid === application.uid ||
                        !application.emailVerified
                      }
                      onClick={() =>
                        void sendAdminAction(
                          application.uid,
                          "PATCH",
                          { role: "doctor" },
                          "Médico aprobado.",
                        )
                      }
                      className="inline-flex min-h-10 items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Aprobar médico
                    </button>
                    <button
                      type="button"
                      disabled={busyUid === application.uid}
                      onClick={() =>
                        void sendAdminAction(
                          application.uid,
                          "POST",
                          {},
                          "Solicitud rechazada.",
                        )
                      }
                      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      Rechazar
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
              Usuarios de Firebase
            </p>
            <h2 className="mt-2 font-serif text-2xl text-ink sm:text-3xl">
              Roles de acceso
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Los pacientes pueden registrarse. Para asignar el rol médico, el
              usuario debe enviar una solicitud y ser aprobado.
            </p>
          </div>

          {errorMessage ? (
            <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
              {errorMessage}
            </p>
          ) : null}
          {feedback ? (
            <p role="status" className="mt-4 rounded-xl bg-mint p-3 text-sm text-brand-dark">
              {feedback}
            </p>
          ) : null}
          {loading ? (
            <p className="mt-4 text-sm text-ink-muted">Cargando usuarios…</p>
          ) : (
            <>
              <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
                <table className="w-full min-w-[42rem] text-left text-sm">
                  <thead className="bg-surface-muted text-xs uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Usuario</th>
                      <th className="px-4 py-3 font-semibold">Correo</th>
                      <th className="px-4 py-3 font-semibold">Rol</th>
                      <th className="px-4 py-3 font-semibold">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {users.map((user) => {
                      const isPending = pendingUids.has(user.uid);
                      const canEdit =
                        user.role !== "admin" &&
                        user.role !== "unknown" &&
                        user.emailVerified &&
                        !user.disabled;
                      return (
                        <tr key={user.uid}>
                          <td className="px-4 py-3 text-ink">
                            <span className="font-medium">
                              {user.displayName || "Sin nombre"}
                            </span>
                            {!user.emailVerified ? (
                              <span className="mt-1 block text-xs text-amber-700">
                                Correo sin verificar
                              </span>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 text-ink-muted">{user.email}</td>
                          <td className="px-4 py-3">
                            {user.role === "admin" || user.role === "unknown" ? (
                              <span className="font-medium text-ink">
                                {user.role === "admin" ? "Administrador" : "Sin rol válido"}
                              </span>
                            ) : (
                              <select
                                aria-label={`Rol para ${user.email}`}
                                value={roleDrafts[user.uid] ?? user.role}
                                disabled={!canEdit || busyUid === user.uid}
                                onChange={(event) => {
                                  const role = event.target.value;
                                  if (role === "patient" || role === "doctor") {
                                    setRoleDrafts((current) => ({
                                      ...current,
                                      [user.uid]: role,
                                    }));
                                  }
                                }}
                                className="min-h-9 rounded-lg border border-line bg-surface px-2 text-sm text-ink disabled:opacity-60"
                              >
                                <option value="patient" disabled={isPending}>
                                  Paciente
                                </option>
                                <option value="doctor">Médico</option>
                              </select>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {user.role !== "admin" && user.role !== "unknown" ? (
                              <button
                                type="button"
                                disabled={
                                  !canEdit ||
                                  busyUid === user.uid ||
                                  roleDrafts[user.uid] === user.role
                                }
                                onClick={() => {
                                  const role = roleDrafts[user.uid];
                                  if (role === "doctor" || role === "patient") {
                                    void sendAdminAction(
                                      user.uid,
                                      "PATCH",
                                      { role },
                                      "Rol actualizado.",
                                    );
                                  }
                                }}
                                className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink-muted hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Guardar
                              </button>
                            ) : (
                              <span className="text-xs text-ink-muted">Protegido</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {users.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-ink-muted">
                          No hay usuarios en esta página.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
              {nextPageToken ? (
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    void loadUsers(nextPageToken);
                  }}
                  disabled={loading}
                  className="mt-4 min-h-10 rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink-muted hover:border-brand hover:text-brand disabled:opacity-60"
                >
                  Ver más usuarios
                </button>
              ) : null}
            </>
          )}
        </section>
      </div>
    </section>
  );
}
