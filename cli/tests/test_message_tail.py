"""The message list can return only the newest rows."""

from agent_server.store.core import AgentStore


def test_list_messages_tail_is_the_newest_rows(tmp_path):
    store = AgentStore(tmp_path / "messages.db")
    session = store.create_session(title="tail", workspace_path=None)
    for index in range(10):
        store.add_message(
            session_id=session.id,
            role="user",
            content=f"row-{index}",
        )
    tail = store.list_messages(session.id, tail=3)
    assert [message.content for message in tail] == ["row-7", "row-8", "row-9"]
    assert len(store.list_messages(session.id)) == 10
    older = store.list_messages(session.id, before=tail[0].id, limit=2)
    assert [message.content for message in older] == ["row-5", "row-6"]
    assert store.list_messages(session.id, before="missing", limit=2) == []
