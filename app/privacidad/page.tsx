import { PageHero } from "@/components/ui/PageHero";
import { Section } from "@/components/ui/Section";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Aviso de privacidad",
  description: "Cómo se tratan los datos en el sitio del consultorio de Hematología.",
  path: "/privacidad",
});

export default function PrivacidadPage() {
  return (
    <>
      <PageHero title="Aviso de privacidad" />
      <Section>
        <div className="mx-auto max-w-3xl space-y-4 leading-relaxed text-ink-muted">
          <p>
            El acceso al consultorio virtual procesa el correo y la contraseña
            de la cuenta mediante Firebase Authentication. La sesión iniciada se
            conserva en una cookie protegida del navegador por hasta cinco días.
          </p>
          <p>
            Al solicitar un turno, se guardan en Cloud Firestore el correo de la
            cuenta, la fecha y el horario preferidos, el tipo de consulta y el
            estado de la solicitud para que el equipo médico pueda revisarla.
            No ingreses diagnósticos, estudios ni otra información clínica en
            esta solicitud.
          </p>
          <p>
            Las videollamadas de prueba utilizan Jitsi público, un servicio
            externo. No compartas nombres reales, diagnósticos, estudios ni otra
            información personal o clínica en esas salas.
          </p>
          <p>
            No se publican resultados médicos individuales. Cualquier
            implementación futura de informes personales deberá incluir
            autenticación y acceso privado.
          </p>
          <p>
            El formulario de preguntas del blog no debe utilizarse para enviar
            datos de salud identificables. Reemplazar este texto por la política
            legal definitiva del grupo.
          </p>
        </div>
      </Section>
    </>
  );
}
