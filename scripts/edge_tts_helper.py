#!/usr/bin/env python3
"""Persistent edge-tts synthesis worker used by scripts/generate-voice.mjs.

Reads one JSON job per line on stdin:
  {"id": 1, "text": "...", "voice": "es-ES-ElviraNeural",
   "rate": "-4%", "pitch": "+4Hz", "volume": "+0%", "out": "C:/tmp/x.mp3"}

Writes one JSON result per line on stdout:
  {"ready": true, "version": "7.4.2"}
  {"id": 1, "ok": true, "bytes": 15552}
  {"id": 1, "ok": false, "error": "..."}

edge-tts is the free Microsoft Edge Read Aloud client (no Azure resource,
no key). Install the pinned version from scripts/requirements-voice.txt.
"""
from __future__ import annotations

import asyncio
import importlib.metadata
import json
import os
import sys

try:
    import edge_tts
except Exception as exc:  # pragma: no cover - startup diagnostics
    sys.stderr.write(
        "No se pudo importar edge_tts. Instala scripts/requirements-voice.txt "
        "en .venv-voice o define EDGE_TTS_PYTHON: %s\n" % exc
    )
    sys.exit(2)

try:
    VERSION = importlib.metadata.version("edge-tts")
except Exception:  # pragma: no cover
    VERSION = getattr(edge_tts, "__version__", "unknown")


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


async def synthesize(job: dict) -> dict:
    job_id = job.get("id")
    out_path = job.get("out")
    tmp_path = f"{out_path}.part"
    try:
        if not out_path:
            raise ValueError("falta out")
        text = str(job.get("text", ""))
        voice = str(job.get("voice", "es-ES-ElviraNeural"))
        if not text:
            raise ValueError("texto vacío")
        rate = str(job.get("rate", "+0%"))
        pitch = str(job.get("pitch", "+0Hz"))
        volume = str(job.get("volume", "+0%"))
        communicate = edge_tts.Communicate(
            text,
            voice,
            rate=rate,
            pitch=pitch,
            volume=volume,
            max_retries=2,
            retry_delay=1.0,
        )
        total = 0
        with open(tmp_path, "wb") as handle:
            async for chunk in communicate.stream():
                if chunk.get("type") != "audio":
                    continue
                data = chunk.get("data") or b""
                if data:
                    handle.write(data)
                    total += len(data)
        if total <= 0:
            raise RuntimeError("edge-tts no devolvió audio")
        os.replace(tmp_path, out_path)
        return {"id": job_id, "ok": True, "bytes": total, "voice": voice}
    except Exception as exc:  # noqa: BLE001 - se devuelve como JSON al generador
        try:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
        except OSError:
            pass
        message = f"{type(exc).__name__}: {exc}"
        return {"id": job_id, "ok": False, "error": message[:600]}


async def main() -> None:
    emit({"ready": True, "version": VERSION})
    loop = asyncio.get_running_loop()
    tasks: set[asyncio.Task] = set()

    async def run(job: dict) -> None:
        emit(await synthesize(job))

    def spawn_job(line: str) -> None:
        line = line.strip()
        if not line:
            return
        try:
            job = json.loads(line)
        except Exception as exc:  # noqa: BLE001
            emit({"id": None, "ok": False, "error": f"JSON inválido: {exc}"})
            return
        task = asyncio.create_task(run(job))
        tasks.add(task)
        task.add_done_callback(tasks.discard)

    while True:
        line = await loop.run_in_executor(None, sys.stdin.readline)
        if not line:
            break
        spawn_job(line)

    if tasks:
        await asyncio.gather(*tasks, return_exceptions=True)


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
