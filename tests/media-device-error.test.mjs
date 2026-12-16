import assert from "node:assert/strict";
import test from "node:test";
import { getMediaDeviceErrorMessage } from "../lib/consultorio/media-device-error.mjs";

test("permission guidance names the exact site origin", () => {
  const message = getMediaDeviceErrorMessage(
    "NotAllowedError",
    "grupoghemas.com.ar",
  );

  assert.match(message, /grupoghemas\.com\.ar/);
  assert.match(message, /Privacidad y seguridad/);
});

test("device-in-use errors are distinguished from permission denials", () => {
  const message = getMediaDeviceErrorMessage("NotReadableError", "localhost");

  assert.match(message, /Cerrá otras aplicaciones/);
  assert.doesNotMatch(message, /no concedió permiso/);
});

test("unknown errors keep an actionable fallback", () => {
  const message = getMediaDeviceErrorMessage("UnknownError", "localhost");

  assert.match(message, /Revisá los permisos del navegador/);
});
