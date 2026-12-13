"""Opening a chat must not replay its whole event log."""

from agent_server.routes.sse_util import WKWEBVIEW_PAD, sse_data
from agent_server.store.core import AgentStore


def _chat(tmp_path):
    store = AgentStore(tmp_path / "events.db")
    session = store.create_session(title="catch up", workspace_path=None)

    def emit(event_type, run_id, payload=None):
        return store.append_event(
            session_id=session.id,
            run_id=run_id,
            event_type=event_type,
            payload=payload or {},
            notify=False,
        )

    return store, session, emit


def test_catch_up_skips_token_chunks_of_finished_runs_only(tmp_path):
    store, session, emit = _chat(tmp_path)
    emit("run.started", "done")
    emit("assistant.delta", "done", {"delta": "old"})
    emit("assistant.message", "done")
    emit("run.completed", "done")
    emit("run.started", "live")
    emit("assistant.delta", "live", {"delta": "typing"})

    caught_up = store.list_events(session.id, skip_settled_deltas=True)
    deltas = [event for event in caught_up if event.type == "assistant.delta"]
    assert [event.run_id for event in deltas] == ["live"]
    assert "assistant.message" in [event.type for event in caught_up]

    everything = store.list_events(session.id)
    assert len([e for e in everything if e.type == "assistant.delta"]) == 2
    without = store.list_events(session.id, exclude_types=("assistant.delta",))
    assert all(event.type != "assistant.delta" for event in without)


def test_stream_resumes_at_the_latest_run(tmp_path):
    store, session, emit = _chat(tmp_path)
    before = len(store.list_events(session.id))
    assert store.resume_sequence(session.id) == 0

    emit("run.started", "first")
    emit("run.completed", "first")
    latest = emit("run.started", "second")
    emit("tool.started", "second")

    cursor = store.resume_sequence(session.id)
    assert cursor == latest.sequence - 1
    replayed = store.list_events(session.id, after_sequence=cursor)
    assert [event.type for event in replayed] == ["run.started", "tool.started"]
    assert len(store.list_events(session.id)) == before + 4


def test_flush_pad_is_optional_per_frame():
    assert sse_data("{}", event_id="t:1").endswith(WKWEBVIEW_PAD)
    assert sse_data("{}", event_id="t:1", pad=False) == "id: t:1\ndata: {}\n\n"
