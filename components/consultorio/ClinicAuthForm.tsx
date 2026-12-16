"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  getIdToken,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { LockKeyhole, Mail, Stethoscope } from "lucide-react";
import {
  getFirebaseClientAuth,
  isFirebaseClientConfigured,
} from "@/lib/firebase/client";

type AuthMode = "login" | "register";
type RegistrationRole = "patient" | "doctor";

async function getApiErrorMessage(response: Response, fallback: string) {
  const responseText = await response.text();
  if (!responseText.trim()) {
    return `${fallback} (HTTP ${response.status}; respuesta vacía).`;
  }

  try {
    const body: unknown = JSON.parse(responseText);
    if (
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
    ) {
      return body.error;
    }
  } catch {
    return `${fallback} (HTTP ${response.status}; respuesta inválida del servidor).`;
  }

  return `${fallback} (HTTP ${response.status}).`;
}

async function readPhotoAsDataUrl(file: File) {
  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (!allowedTypes.includes(file.type)) {
    throw new Error("La foto debe ser JPG, PNG o WebP.");
  }
  if (file.size > 250_000) {
    throw new Error("La foto es demasiado grande. Usá una imagen de hasta 250 KB.");
  }

  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
        return;
      }
      reject(new Error("No se pudo leer la foto del profesional."));
    };
    reader.onerror = () =>
      reject(new Error("No se pudo leer la foto del profesional."));
    reader.readAsDataURL(file);
  });
}

async function submitDoctorApplication(
  user: User,
  fullName: string,
  licenseNumber: string,
  photoDataUrl: string,
) {
  const response = await fetch("/api/auth/doctor-applications", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      idToken: await getIdToken(user, true),
      fullName,
      licenseNumber,
      photoDataUrl,
    }),
  });
  if (!response.ok) {
    throw new Error(
      await getApiErrorMessage(
        response,
        "No se pudo enviar la solicitud médica.",
      ),
    );
  }
}

function getAuthErrorMessage(error: unknown) {
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code
      : "";

  const messages: Record<string, string> = {
    "auth/email-already-in-use": "Ya existe una cuenta con ese correo.",
    "auth/invalid-credential": "El correo o la contraseña no son correctos.",
    "auth/invalid-email": "Ingresá un correo electrónico válido.",
    "auth/too-many-requests":
      "Hubo demasiados intentos. Esperá un momento e intentá nuevamente.",
    "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.",
    "auth/network-request-failed":
      "No se pudo conectar con Firebase. Revisá tu conexión.",
  };

  return messages[code] ?? "No se pudo completar la autenticación. Intentá nuevamente.";
}

function getSubmitErrorMessage(error: unknown) {
  if (error instanceof Error && !("code" in error)) {
    return error.message;
  }
  return getAuthErrorMessage(error);
}

export function ClinicAuthForm({
  configured,
  missingVariables,
}: {
  configured: boolean;
  missingVariables: string[];
}) {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("login");
  const [registrationRole, setRegistrationRole] =
    useState<RegistrationRole>("patient");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [retryDoctorApplication, setRetryDoctorApplication] = useState<{
    fullName: string;
    licenseNumber: string;
    photoDataUrl: string;
  } | null>(null);
  const authConfigured = configured && isFirebaseClientConfigured();
  const displayedMissingVariables =
    missingVariables.length > 0
      ? missingVariables
      : [
          "NEXT_PUBLIC_FIREBASE_API_KEY",
          "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
          "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
          "NEXT_PUBLIC_FIREBASE_APP_ID",
        ];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authConfigured) {
      setErrorMessage(
        "La autenticación todavía no está configurada. Completá las variables indicadas y reiniciá el servidor.",
      );
      return;
    }

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    const fullName = String(formData.get("fullName") ?? "")
      .trim()
      .replace(/\s+/g, " ");
    const licenseNumber = String(formData.get("licenseNumber") ?? "").trim();
    const photoFile = formData.get("photo");
    let photoDataUrl = "";
    if (
      mode === "register" &&
      registrationRole === "doctor" &&
      (fullName.length < 2 ||
        fullName.length > 120 ||
        licenseNumber.length < 2 ||
        licenseNumber.length > 80)
    ) {
      setErrorMessage(
        "Ingresá un nombre completo y una matrícula profesional válidos.",
      );
      return;
    }
    if (mode === "register" && registrationRole === "doctor") {
      if (!(photoFile instanceof File) || photoFile.size === 0) {
        setErrorMessage("Agregá una foto del profesional para enviar la solicitud.");
        return;
      }
      try {
        photoDataUrl = await readPhotoAsDataUrl(photoFile);
      } catch (error) {
        setErrorMessage(getSubmitErrorMessage(error));
        return;
      }
    }

    setBusy(true);
    setFeedback("");
    setErrorMessage("");

    try {
      const auth = getFirebaseClientAuth();
      if (mode === "register") {
        const credential = await createUserWithEmailAndPassword(
          auth,
          email,
          password,
        );
        if (registrationRole === "doctor") {
          try {
            await updateProfile(credential.user, { displayName: fullName });
            await submitDoctorApplication(
              credential.user,
              fullName,
              licenseNumber,
              photoDataUrl,
            );
            await sendEmailVerification(credential.user);
            await signOut(auth);
            setRetryDoctorApplication(null);
            setFeedback(
              "Solicitud médica enviada. Verificá tu correo; el administrador revisará tus datos antes de habilitar el acceso.",
            );
          } catch (error) {
            setRetryDoctorApplication({ fullName, licenseNumber, photoDataUrl });
            setErrorMessage(
              `La cuenta se creó, pero no se completó el envío de la solicitud. Podés reintentarlo. ${getSubmitErrorMessage(error)}`,
            );
          }
        } else {
          await sendEmailVerification(credential.user);
          await signOut(auth);
          setFeedback(
            "Cuenta creada como paciente. Revisá tu correo y verificá la dirección antes de iniciar sesión.",
          );
        }
        setMode("login");
        return;
      }

      const credential = await signInWithEmailAndPassword(auth, email, password);
      await credential.user.reload();
      if (!credential.user.emailVerified) {
        await sendEmailVerification(credential.user);
        await signOut(auth);
        setFeedback(
          "Primero verificá tu correo. Te enviamos un nuevo enlace de verificación.",
        );
        return;
      }

      const idToken = await getIdToken(credential.user, true);
      const response = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      if (!response.ok) {
        await signOut(auth);
        throw new Error(
          await getApiErrorMessage(response, "No se pudo iniciar la sesión."),
        );
      }

      await signOut(auth);
      router.refresh();
    } catch (error) {
      setErrorMessage(getSubmitErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function retryDoctorRequest() {
    const profile = retryDoctorApplication;
    const auth = getFirebaseClientAuth();
    const user = auth.currentUser;
    if (!profile || !user) {
      setErrorMessage(
        "Iniciá sesión con la cuenta médica creada para volver a enviar la solicitud.",
      );
      return;
    }

    setBusy(true);
    setErrorMessage("");
    setFeedback("");
    try {
      await submitDoctorApplication(
        user,
        profile.fullName,
        profile.licenseNumber,
        profile.photoDataUrl,
      );
      await sendEmailVerification(user);
      await signOut(auth);
      setRetryDoctorApplication(null);
      setFeedback(
        "Solicitud médica enviada. Verificá tu correo; el administrador revisará tus datos antes de habilitar el acceso.",
      );
    } catch (error) {
      setErrorMessage(getSubmitErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-xl rounded-3xl border border-line bg-surface p-6 shadow-card sm:p-8">
      <div className="flex items-start gap-4">
        <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-mint text-brand">
          <Stethoscope className="h-6 w-6" aria-hidden="true" />
        </span>
        <div>
          <h2 className="font-serif text-2xl text-ink">
            {mode === "login"
              ? "Ingresá a tu cuenta"
              : registrationRole === "doctor"
                ? "Solicitar acceso médico"
                : "Crear cuenta de paciente"}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            Pacientes y profesionales ingresan con correo y contraseña. El rol
            médico requiere autorización administrativa.
          </p>
        </div>
      </div>

      {!authConfigured ? (
        <div
          role="status"
          className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950"
        >
          {process.env.NODE_ENV === "production" ? (
            <p>
              El acceso al consultorio virtual aún no está habilitado. El equipo
              administrador debe configurar Firebase en las variables de
              entorno de Vercel y volver a desplegar el sitio.
            </p>
          ) : (
            <>
              <p>
                El formulario está visible, pero todavía no está habilitado.
                Faltan estas variables en{" "}
                <code className="font-semibold">.env.local</code>:
              </p>
              <ul className="mt-2 list-inside list-disc space-y-1">
                {displayedMissingVariables.map((name) => (
                  <li key={name}>
                    <code className="font-semibold">{name}</code>
                  </li>
                ))}
              </ul>
              <p className="mt-3">
                Copiá sus nombres desde <code>.env.example</code>, completalos
                con la configuración de Firebase y reiniciá el servidor. No
                compartas la clave privada de Firebase Admin.
              </p>
            </>
          )}
        </div>
      ) : null}

      <form className="mt-6 space-y-4" onSubmit={submit}>
        {mode === "register" ? (
          <fieldset>
            <legend className="mb-2 block text-sm font-medium text-ink">
              Tipo de cuenta
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {(["patient", "doctor"] as const).map((role) => (
                <button
                  key={role}
                  type="button"
                  aria-pressed={registrationRole === role}
                  disabled={busy || !authConfigured}
                  onClick={() => setRegistrationRole(role)}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-sm font-semibold transition ${
                    registrationRole === role
                      ? "border-brand bg-mint text-brand"
                      : "border-line text-ink-muted hover:border-brand"
                  }`}
                >
                  {role === "patient" ? "Paciente" : "Médico"}
                </button>
              ))}
            </div>
          </fieldset>
        ) : null}
        {mode === "register" && registrationRole === "doctor" ? (
          <>
            <label
              className="block text-sm font-medium text-ink"
              htmlFor="clinic-full-name"
            >
              Nombre completo
            </label>
            <input
              id="clinic-full-name"
              name="fullName"
              type="text"
              autoComplete="name"
              minLength={2}
              maxLength={120}
              required
              disabled={!authConfigured || busy}
              className="min-h-12 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink disabled:cursor-not-allowed disabled:opacity-60"
            />
            <label
              className="block text-sm font-medium text-ink"
              htmlFor="clinic-license-number"
            >
              Matrícula profesional
            </label>
            <input
              id="clinic-license-number"
              name="licenseNumber"
              type="text"
              minLength={2}
              maxLength={80}
              required
              disabled={!authConfigured || busy}
              className="min-h-12 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink disabled:cursor-not-allowed disabled:opacity-60"
            />
            <label
              className="block text-sm font-medium text-ink"
              htmlFor="clinic-doctor-photo"
            >
              Foto del profesional{" "}
              <span className="font-normal text-ink-muted">(opcional)</span>
            </label>
            <input
              id="clinic-doctor-photo"
              name="photo"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={!authConfigured || busy}
              className="block min-h-12 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink file:mr-3 file:rounded-lg file:border-0 file:bg-mint file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand disabled:cursor-not-allowed disabled:opacity-60"
            />
            <p className="-mt-2 text-xs leading-relaxed text-ink-muted">
              JPG, PNG o WebP. M?ximo 250 KB.
            </p>
          </>
        ) : null}
        <label className="block text-sm font-medium text-ink" htmlFor="clinic-email">
          Correo electrónico
        </label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
          <input
            id="clinic-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            disabled={!authConfigured || busy}
            className="min-h-12 w-full rounded-xl border border-line bg-surface pl-10 pr-3 text-sm text-ink disabled:cursor-not-allowed disabled:opacity-60"
          />
        </div>
        <label className="block text-sm font-medium text-ink" htmlFor="clinic-password">
          Contraseña
        </label>
        <div className="relative">
          <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
          <input
            id="clinic-password"
            name="password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            minLength={6}
            required
            disabled={!authConfigured || busy}
            className="min-h-12 w-full rounded-xl border border-line bg-surface pl-10 pr-3 text-sm text-ink disabled:cursor-not-allowed disabled:opacity-60"
          />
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
        <button
          type="submit"
          disabled={busy || !authConfigured}
          className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand px-4 py-3 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy
            ? "Procesando..."
            : mode === "login"
              ? "Iniciar sesión"
              : registrationRole === "doctor"
                ? "Enviar solicitud médica"
                : "Crear cuenta de paciente"}
        </button>
      </form>
      {retryDoctorApplication ? (
        <button
          type="button"
          disabled={busy || !authConfigured}
          onClick={() => void retryDoctorRequest()}
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-brand px-4 py-2 text-sm font-semibold text-brand hover:bg-mint disabled:cursor-not-allowed disabled:opacity-60"
        >
          Reintentar envío de solicitud médica
        </button>
      ) : null}
      <p className="mt-5 text-center text-sm text-ink-muted">
        {mode === "login" ? "¿Sos paciente y no tenés cuenta?" : "¿Ya tenés cuenta?"}{" "}
        <button
          type="button"
          disabled={!authConfigured || busy}
          onClick={() => {
            setMode(mode === "login" ? "register" : "login");
            setFeedback("");
            setErrorMessage("");
          }}
          className="font-semibold text-brand underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:opacity-60"
        >
          {mode === "login" ? "Registrate" : "Iniciá sesión"}
        </button>
      </p>

      <p className="mt-5 text-xs leading-relaxed text-ink-muted">
        No ingreses información clínica en esta maqueta. La agenda, las citas y
        el historial aún son demostrativos.
      </p>
    </section>
  );
}
