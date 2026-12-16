/**
 * @param {string} errorName
 * @param {string} hostname
 * @returns {string}
 */
export function getMediaDeviceErrorMessage(errorName, hostname) {
  const messages = {
    NotAllowedError: `Chrome o Windows no concedió permiso para cámara y micrófono en ${hostname}. En el candado de esta dirección, abrí «Configuración del sitio» y permití ambos dispositivos para este dominio. Si ya están permitidos, revisá en Windows Configuración > Privacidad y seguridad > Cámara y Micrófono que el acceso esté habilitado para aplicaciones de escritorio. Luego recargá la página.`,
    NotFoundError:
      "No se encontró una cámara o un micrófono disponible en este dispositivo.",
    NotReadableError:
      "Chrome recibió permiso, pero no pudo abrir la cámara o el micrófono. Cerrá otras aplicaciones que los estén usando y revisá la conexión del dispositivo.",
    SecurityError:
      "El navegador bloqueó el acceso. Esta función requiere HTTPS o localhost.",
  };
  return (
    messages[errorName] ??
    "No se pudo comprobar la cámara y el micrófono. Revisá los permisos del navegador e intentá nuevamente."
  );
}
