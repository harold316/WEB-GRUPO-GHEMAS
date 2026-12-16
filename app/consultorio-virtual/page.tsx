import { CalendarDays, MessageCircle, Video } from "lucide-react";
import { cookies } from "next/headers";
import { CtaBanner } from "@/components/cta/CtaBanner";
import { Card } from "@/components/ui/Card";
import { MedicalNotice } from "@/components/ui/MedicalNotice";
import { PageHero } from "@/components/ui/PageHero";
import { Section, SectionHeading } from "@/components/ui/Section";
import { ClinicAuthForm } from "@/components/consultorio/ClinicAuthForm";
import { ClinicAdminDashboard } from "@/components/consultorio/ClinicAdminDashboard";
import { VirtualClinicDemo } from "@/components/consultorio/VirtualClinicDemo";
import { profesionales } from "@/data/profesionales";
import { getClinicUser } from "@/lib/firebase/session";
import { pageMetadata } from "@/lib/seo";
import { fullProfessionalName } from "@/lib/utils";

export const metadata = pageMetadata({
  title: "Consultorio virtual",
  description:
    "Acceso al consultorio virtual de Grupo GHEMAS para pacientes y profesionales.",
  path: "/consultorio-virtual",
});

function getMissingFirebaseVariables() {
  const variables = {
    NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID:
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    NEXT_PUBLIC_FIREBASE_APP_ID: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    FIREBASE_ADMIN_PROJECT_ID: process.env.FIREBASE_ADMIN_PROJECT_ID,
    FIREBASE_ADMIN_CLIENT_EMAIL: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
    FIREBASE_ADMIN_PRIVATE_KEY: process.env.FIREBASE_ADMIN_PRIVATE_KEY,
  };

  return Object.entries(variables)
    .filter(([, value]) => !value)
    .map(([name]) => name);
}

const steps = [
  {
    icon: MessageCircle,
    title: "Solicitá tu turno",
    text: "Elegí la fecha y el horario que preferís desde tu espacio de paciente.",
  },
  {
    icon: CalendarDays,
    title: "El médico revisa la solicitud",
    text: "La solicitud aparece en la agenda médica para que el profesional la acepte o la rechace.",
  },
  {
    icon: Video,
    title: "Consultá el estado",
    text: "Podés volver a tu agenda para ver si el médico aceptó o rechazó el turno.",
  },
];

export default async function ConsultorioVirtualPage() {
  const cookieStore = await cookies();
  const missingFirebaseVariables = getMissingFirebaseVariables();
  const firebaseConfigured = missingFirebaseVariables.length === 0;
  const clinicUser = firebaseConfigured
    ? await getClinicUser(cookieStore.get("ghemas_session")?.value)
    : null;

  return (
    <>
      <PageHero
        eyebrow="Atención a distancia"
        title="Consultorio virtual"
        description="Ingresá con tu cuenta de paciente o profesional para acceder al espacio virtual."
      />
      <Section>
        <SectionHeading
          eyebrow="Acceso virtual"
          title={clinicUser ? "Tu espacio virtual" : "Acceso para pacientes y médicos"}
          description={
            clinicUser
              ? "Tu identidad y rol se verificaron con Firebase. Desde aquí podés solicitar turnos y consultar su estado."
              : "Iniciá sesión con correo y contraseña. Los pacientes pueden crear una cuenta; el acceso médico lo habilita un administrador."
          }
        />
        <div className="mt-8">
          {clinicUser ? (
            clinicUser.role === "admin" ? (
              <ClinicAdminDashboard email={clinicUser.email} />
            ) : (
              <VirtualClinicDemo
                role={clinicUser.role}
                email={clinicUser.email}
                professionals={profesionales.map((professional) => ({
                  id: professional.id,
                  name: fullProfessionalName(professional),
                  specialty: professional.especialidad,
                  photo: professional.foto,
                  available: false,
                }))}
              />
            )
          ) : (
            <ClinicAuthForm
              configured={firebaseConfigured}
              missingVariables={missingFirebaseVariables}
            />
          )}
        </div>
      </Section>

      <Section className="bg-surface-muted">
        <SectionHeading
          eyebrow="¿Cómo funciona?"
          title="Tres pasos para coordinar tu consulta"
          description="El médico revisa tu preferencia y la confirma o rechaza desde su agenda."
        />
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {steps.map(({ icon: Icon, title, text }, index) => (
            <Card key={title}>
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-mint text-brand">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-brand">
                Paso {index + 1}
              </p>
              <h2 className="mt-2 font-serif text-xl text-ink">{title}</h2>
              <p className="mt-3 text-sm leading-relaxed text-ink-muted">{text}</p>
            </Card>
          ))}
        </div>
        <div className="mt-8 space-y-4">
          <MedicalNotice />
          <p className="rounded-2xl border border-line bg-surface-muted p-5 text-sm leading-relaxed text-ink-muted">
            La consulta virtual no reemplaza la atención presencial cuando el
            equipo de salud la considera necesaria. No uses este canal para
            urgencias; ante una emergencia, acudí a un servicio de atención
            inmediata. No envíes estudios ni información clínica sensible por
            WhatsApp hasta recibir indicaciones del equipo.
          </p>
        </div>
      </Section>
      <CtaBanner
        title="Coordiná tu consulta virtual"
        text="Escribinos por WhatsApp y consultá la disponibilidad de atención a distancia."
        label="Solicitar consulta virtual"
        message="Hola, quisiera consultar por un turno en el consultorio virtual de Hematología."
      />
    </>
  );
}
