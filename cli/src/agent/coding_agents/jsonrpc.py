"""Newline-delimited JSON-RPC client used by Codex app-server and ACP."""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import Awaitable, Callable
from typing import Any

logger = logging.getLogger(__name__)

RequestHandler = Callable[[str, dict[str, Any]], Awaitable[Any]]
NotifyHandler = Callable[[str, dict[str, Any]], Awaitable[None]]


class JsonRpcError(RuntimeError):
    def __init__(self, message: str, *, code: int | None = None, data: Any = None):
        super().__init__(message)
        self.code = code
        self.data = data


class JsonRpcProcess:
    """Spawn a child that speaks NDJSON JSON-RPC on stdio."""

    def __init__(
        self,
        argv: list[str],
        *,
        cwd: str | None = None,
        env: dict[str, str] | None = None,
        on_request: RequestHandler | None = None,
        on_notify: NotifyHandler | None = None,
    ) -> None:
        self.argv = argv
        self.cwd = cwd
        self.env = env
        self.on_request = on_request
        self.on_notify = on_notify
        self._proc: asyncio.subprocess.Process | None = None
        self._next_id = 1
        self._pending: dict[int, asyncio.Future[Any]] = {}
        self._reader: asyncio.Task[None] | None = None
        self._write_lock = asyncio.Lock()

    @property
    def pid(self) -> int | None:
        return None if self._proc is None else self._proc.pid

    async def start(self) -> None:
        self._proc = await asyncio.create_subprocess_exec(
            *self.argv,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=self.cwd,
            env=self.env,
        )
        self._reader = asyncio.create_task(self._read_loop(), name="jsonrpc-read")

    async def request(self, method: str, params: dict[str, Any] | None = None) -> Any:
        if self._proc is None or self._proc.stdin is None:
            raise JsonRpcError("JSON-RPC process is not running")
        req_id = self._next_id
        self._next_id += 1
        loop = asyncio.get_running_loop()
        fut: asyncio.Future[Any] = loop.create_future()
        self._pending[req_id] = fut
        await self._write({"jsonrpc": "2.0", "id": req_id, "method": method, "params": params or {}})
        return await fut

    async def notify(self, method: str, params: dict[str, Any] | None = None) -> None:
        await self._write({"jsonrpc": "2.0", "method": method, "params": params or {}})

    async def close(self) -> None:
        proc = self._proc
        self._proc = None
        if self._reader is not None:
            self._reader.cancel()
            self._reader = None
        for fut in self._pending.values():
            if not fut.done():
                fut.set_exception(JsonRpcError("JSON-RPC process closed"))
        self._pending.clear()
        if proc is None:
            return
        if proc.stdin is not None:
            proc.stdin.close()
        if proc.returncode is None:
            proc.terminate()
            try:
                await asyncio.wait_for(proc.wait(), timeout=3)
            except TimeoutError:
                proc.kill()
                await proc.wait()

    async def _write(self, payload: dict[str, Any]) -> None:
        if self._proc is None or self._proc.stdin is None:
            raise JsonRpcError("JSON-RPC process is not running")
        line = json.dumps(payload, separators=(",", ":")) + "\n"
        async with self._write_lock:
            self._proc.stdin.write(line.encode("utf-8"))
            await self._proc.stdin.drain()

    async def _read_loop(self) -> None:
        assert self._proc is not None and self._proc.stdout is not None
        try:
            while True:
                raw = await self._proc.stdout.readline()
                if not raw:
                    break
                line = raw.decode("utf-8", errors="replace").strip()
                if not line:
                    continue
                try:
                    msg = json.loads(line)
                except json.JSONDecodeError:
                    logger.debug("ignoring non-JSON line from %s: %s", self.argv[0], line[:200])
                    continue
                await self._dispatch(msg)
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001
            logger.exception("JSON-RPC reader failed for %s", self.argv)
        finally:
            for fut in list(self._pending.values()):
                if not fut.done():
                    fut.set_exception(JsonRpcError("JSON-RPC process exited"))
            self._pending.clear()

    async def _dispatch(self, msg: dict[str, Any]) -> None:
        if "id" in msg and ("result" in msg or "error" in msg) and "method" not in msg:
            fut = self._pending.pop(int(msg["id"]), None)
            if fut is None or fut.done():
                return
            if "error" in msg:
                err = msg["error"] or {}
                fut.set_exception(
                    JsonRpcError(
                        str(err.get("message") or "JSON-RPC error"),
                        code=err.get("code"),
                        data=err.get("data"),
                    )
                )
            else:
                fut.set_result(msg.get("result"))
            return
        method = str(msg.get("method") or "")
        params = msg.get("params") if isinstance(msg.get("params"), dict) else {}
        if "id" in msg and method:
            result: Any = None
            error: dict[str, Any] | None = None
            try:
                if self.on_request is not None:
                    result = await self.on_request(method, params)
            except Exception as exc:  # noqa: BLE001
                error = {"code": -32000, "message": str(exc)}
            reply: dict[str, Any] = {"jsonrpc": "2.0", "id": msg["id"]}
            if error is not None:
                reply["error"] = error
            else:
                reply["result"] = result if result is not None else {}
            await self._write(reply)
            return
        if method and self.on_notify is not None:
            await self.on_notify(method, params)
