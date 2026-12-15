# Consultorio virtual

## Estado actual

La página incluye acceso con Firebase para pacientes, médicos y
administradores, además de una solicitud de turno que abre WhatsApp y una sala
de videollamada de prueba con Jitsi. Los perfiles, citas e historial son datos
ficticios; la autenticación no habilita almacenamiento clínico ni turnos reales.

La comprobación de cámara y micrófono ocurre sólo al pulsar el botón en la sala
de espera. El navegador solicita permiso y la vista previa se reproduce
localmente. Las pistas se detienen al salir de la sala de espera.

## Jitsi de prueba

`.env.example` configura `NEXT_PUBLIC_JITSI_DOMAIN=meet.jit.si`. La llamada se
carga sólo después de confirmar el aviso de uso público y entrar a una sala. El
código se genera con aleatoriedad criptográfica y se puede compartir para que
otro participante use la misma sala.

Jitsi público no autentica a los participantes de esta aplicación: cualquiera
que obtenga el código puede intentar entrar. Usá exclusivamente nombres y
contenido de prueba. No compartas diagnósticos, estudios ni otros datos
personales o clínicos.

## Acceso con Firebase

El inicio de sesión usa Firebase Authentication con correo y contraseña. Para
habilitarlo:

1. En Firebase Console, creá o seleccioná un proyecto y habilitá el proveedor
   **Email/Password** en Authentication.
2. Registrá una aplicación web en el proyecto y copiá sus valores en las
   variables `NEXT_PUBLIC_FIREBASE_*` de `.env.local`.
3. Habilitá Cloud Firestore en el mismo proyecto. Las solicitudes médicas se
   guardan en `clinicDoctorApplications` usando Firebase Admin desde el servidor.
   En las reglas de Firestore, denegá el acceso cliente a esa colección:

   ```text
   match /clinicDoctorApplications/{uid} {
     allow read, write: if false;
   }
   ```

   Si ya tenés reglas, agregá esta regla sin reemplazar las de tus otras
   colecciones. El SDK Admin del servidor accede con la cuenta de servicio y
   omite las reglas de cliente.
4. Creá una cuenta de servicio en **Project settings → Service accounts**.
   Guardá el `project_id`, `client_email` y `private_key` en las variables
   `FIREBASE_ADMIN_*` de `.env.local`. No publiques ni compartas esta clave.
5. Reiniciá el servidor de desarrollo después de editar `.env.local`.
6. Para producción, agregá en Vercel → **Settings → Environment Variables** las
   variables `NEXT_PUBLIC_FIREBASE_API_KEY`,
   `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID` y
   `NEXT_PUBLIC_FIREBASE_APP_ID`, además de
   `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL` y
   `FIREBASE_ADMIN_PRIVATE_KEY`. Asignalas al entorno **Production** (y a
   **Preview** si corresponde) y redeplegá después de guardarlas. La clave
   privada de Admin no debe llevar el prefijo `NEXT_PUBLIC_` ni compartirse.

El formulario de acceso se muestra aunque falte configuración, pero permanece
deshabilitado hasta completar las variables públicas de Firebase y las
credenciales privadas del servidor.

Los pacientes pueden registrarse y deben verificar su correo antes de iniciar
sesión. Para solicitar acceso médico, el usuario se registra como médico con
nombre completo y matrícula profesional. La solicitud queda pendiente; el
usuario debe verificar su correo y un administrador debe aprobarla antes de
que pueda entrar al panel médico. Un médico pendiente o rechazado no recibe una
sesión del consultorio.

## Primer administrador y gestión de roles

1. Creá en Firebase Authentication la cuenta que será el primer administrador
   y verificá su correo.
2. Con `FIREBASE_ADMIN_*` configurado en `.env.local`, asignale el rol desde la
   terminal local:

```powershell
npm run firebase:admin -- administrador@dominio.com
```

El comando sólo puede ejecutarse en un entorno de confianza; exige una cuenta
habilitada y con correo verificado. Después, iniciá sesión nuevamente y abrí
`/consultorio-virtual`. El administrador puede revisar solicitudes médicas,
aprobarlas o rechazarlas, y asignar roles de paciente o médico a usuarios de
Firebase existentes. Para aprobar un médico desde el listado de roles, debe
tener una solicitud pendiente. El rol de administrador sólo se asigna mediante
el comando local.

Para aprobar manualmente un médico fuera del panel, primero creá su usuario y
verificá su correo; luego ejecutá desde un entorno administrativo:

```powershell
npm run firebase:doctor -- medico@dominio.com
```

Los roles se guardan como custom claims de Firebase; las operaciones de gestión
se validan en Route Handlers protegidos por la cookie de sesión `HttpOnly`.
Los cambios de rol revocan las sesiones anteriores, por lo que el usuario debe
iniciar sesión de nuevo para recibir los permisos actualizados. Las sesiones
duran cinco días.

Firestore sólo guarda las solicitudes de acceso médico; la agenda, las citas,
el historial y la ficha médica siguen siendo datos ficticios. No ingreses
información clínica ni uses Jitsi público para consultas reales. Antes de
habilitar datos clínicos se necesitan reglas de acceso por paciente y cita, y
una videollamada configurada para el uso clínico previsto.

Para atención clínica, reemplazá Jitsi público por una instancia configurada
para el uso previsto, autentica a los participantes en el servidor y entrega
salas sólo a los integrantes de una cita autorizada. Un nombre de sala difícil
de adivinar no sustituye autenticación, permisos ni una revisión de privacidad.
