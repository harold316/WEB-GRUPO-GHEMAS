import argparse
import json
import os
import sys
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


def chat(message: str, model: str, host: str) -> str:
    request = Request(
        f"{host.rstrip('/')}/api/chat",
        data=json.dumps(
            {
                "model": model,
                "messages": [{"role": "user", "content": message}],
                "stream": False,
            }
        ).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urlopen(request, timeout=300) as response:
            result = json.loads(response.read().decode("utf-8"))
    except HTTPError as error:
        details = error.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Ollama respondio con HTTP {error.code}: {details}") from error
    except (URLError, TimeoutError) as error:
        raise RuntimeError(
            f"No se pudo conectar con Ollama en {host}. Verifica que Ollama este iniciado."
        ) from error
    except json.JSONDecodeError as error:
        raise RuntimeError("Ollama devolvio una respuesta JSON invalida.") from error

    response_message = result.get("message")
    if not isinstance(response_message, dict) or not isinstance(
        response_message.get("content"), str
    ):
        raise RuntimeError("La respuesta de Ollama no contiene texto del modelo.")

    return response_message["content"]


def main() -> int:
    parser = argparse.ArgumentParser(description="Envia un mensaje a un modelo local de Ollama.")
    parser.add_argument("message", nargs="?", default="Hola", help="Mensaje para el modelo")
    parser.add_argument(
        "--model",
        default=os.environ.get("OLLAMA_MODEL", "llama3.1:8b"),
        help="Modelo local de Ollama (por defecto: llama3.1:8b)",
    )
    args = parser.parse_args()
    host = os.environ.get("OLLAMA_HOST", "http://127.0.0.1:11434")

    try:
        response = chat(args.message, args.model, host)
    except RuntimeError as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1

    print("Respuesta del modelo:", response)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
