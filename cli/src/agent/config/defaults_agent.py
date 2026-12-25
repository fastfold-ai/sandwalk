"""Default config values for sandbox, agent runtime, enterprise, knowledge, ops."""

from pathlib import Path

from .constants import CONFIG_DIR

DEFAULTS_AGENT = {
    "sandbox.timeout": 30,
    # Home, not cwd. The macOS app launches with cwd `/`, and `/outputs` is
    # on the read-only system volume.
    "sandbox.output_dir": str(CONFIG_DIR / "outputs"),
    "sandbox.max_retries": 2,
    # Deepagents filesystem/execute backend: "builtin" (local FilesystemBackend)
    # or "modal" (langchain-modal ModalSandbox). Domain tools stay on the host.
    "sandbox.backend": "builtin",
    "sandbox.modal_app": "sandwalk",
    "sandbox.cpu_image": "python:3.12-slim",
    "sandbox.gpu_image": "pytorch/pytorch:2.4.0-cuda12.4-cudnn9-runtime",
    "sandbox.pip_packages": "pandas,numpy,scipy,scikit-learn,matplotlib,seaborn",
    "sandbox.compute_type": "cpu",
    "sandbox.gpu_class": "T4",
    "sandbox.cpu_cores": 2.0,
    "sandbox.ram_gb": 8.0,
    "sandbox.idle_ttl_seconds": 600,
    # Hard stop for a Modal sandbox, in seconds (Modal allows up to 24 hours).
    # Unset keeps the old rule: ``sandbox.timeout`` read as minutes (30 min).
    "sandbox.max_lifetime_seconds": None,

    "agent.max_iterations": 3,
    # Tool-calling strategy for the deepagents runtime: "ptc" (Programmatic Tool
    # Calling, default — domain tools are injected as Python callables inside
    # run_python and the model invokes them in code, with only a compact catalog
    # + search_tools in context) or "native" (each domain tool exposed as its own
    # LangChain tool schema). PTC significantly reduces per-call input tokens and
    # removes the OpenAI tool-count ceiling. Set to "native" to restore per-tool
    # schemas.
    "agent.tool_mode": "ptc",
    # Always-on prompt / Deep Agents surface size: high | medium | low.
    # high = full (default); medium ≈5k context; low ≈2.5–3k. Skills stay on.
    "agent.knowledge_level": "high",
    # Tool-call rendering (deepagents runtime only). When True, tools print as
    # collapsed one-liners: "✓ Ran name ▸". Set False for always-verbose cards
    # (args + output under every tool).
    "agent.group_tool_traces": True,
    # 0 = all tools collapsed (default). N > 0 = keep the last N tools in a
    # batch for full detail when the model resumes writing; older ones stay
    # compact. Errors always show their message.
    "agent.tool_trace_detail_limit": 0,
    # Max model↔tool loop iterations for the deepagents (LangGraph) runtime.
    # LangGraph requires a finite cap; default is effectively unlimited for
    # long training / fold / download workflows. Override via CLI:
    #   sandwalk config set agent.recursion_limit 0   # unlimited
    # or Dashboard → Agent → Runtime in the Mac/web app.
    "agent.recursion_limit": 100_000,
    # Legacy soft turn budget (only used if recursion_limit is explicitly cleared).
    "agent.max_sdk_turns": 500,
    # Capacity gate (Runtime → Capacity). 0 = sized from the core count.
    "agent.max_concurrent_runs": 0,
    "agent.min_free_memory_mb": 2048,
    "agent.enable_experimental_tools": False,
    "skills.allow_agent_install": True,
    "agent.observer_model": None,
    "agent.executor_max_retries": 2,
    "agent.executor_loop_limit": 50,
    "agent.observer_confidence_threshold": 0.8,
    "agent.synthesis_max_tokens": 8192,
    "agent.enforce_grounded_synthesis": True,
    "agent.enforce_claim_content_validation": True,
    "agent.confidence_scoring_enabled": True,
    "agent.min_step_success_rate": 0.5,
    "agent.require_key_evidence_section": True,
    "agent.allow_creative_hypotheses": True,
    "agent.max_hypotheses": 3,
    "agent.grounding_repair_retries": 1,
    "agent.log_evidence_store": True,
    "agent.memory_retrieval_enabled": True,
    "agent.memory_retrieval_limit": 3,
    "agent.verifier_model": None,
    "agent.verifier_provider": None,
    "agent.verifier_repair_retries": 1,
    "agent.quality_gate_enabled": True,
    "agent.quality_gate_strict": False,
    "agent.quality_gate_repair_retries": 1,
    "agent.quality_gate_repair_non_strict": False,
    "agent.quality_gate_min_next_steps": 2,
    "agent.quality_gate_max_next_steps": 3,
    "agent.synthesis_style": "standard",
    "agent.profile": "research",
    # coding is the default working mode. science turns on the domain
    # synthesis rules. The identity stays general either way.
    "agent.work_profile": "coding",
    # Active specialist slug for interactive/batch CLI runs (empty = global).
    "agent.cli_specialist": "",
    # CLI-only sandbox preference (Local vs Modal). Independent of web
    # dashboard ``sandbox.backend`` — see agent.sandbox_manage.
    "agent.cli_sandbox": "builtin",
    "agent.enable_claude_code_tool": False,
    "agent.parallel_default_count": 3,
    "agent.parallel_auto_suggest": True,
    "agent.parallel_max_threads": 5,
    "agent.background_watch_timeout_s": 7200,
    "agent.interrupt_drain_timeout_s": 10,
    "agent.planner_max_tools": 90,
    "agent.planner_compact_tool_descriptions": True,
    # True = Plan mode (author plans/*.md); False = Agent mode (execute).
    "agent.plan_preview": False,
    "agent.tool_health_enabled": True,
    "agent.tool_health_fail_threshold": 2,
    "agent.tool_health_failure_window_s": 1800,
    "agent.tool_health_suppress_seconds": 900,
    "agent.preflight_validation_enabled": True,
    "agent.skills.max_catalog_entries": 250,
    "agent.skills.max_active": 6,
    "agent.skills.max_prompt_chars": 120000,
    "agent.skills.catalog_description_chars": 140,
    "agent.skills.index_snippet_chars": 8000,

    "enterprise.enforce_policy": False,
    "enterprise.audit_enabled": True,
    "enterprise.audit_dir": str(CONFIG_DIR / "audit"),
    "enterprise.blocked_tools": "",
    "enterprise.blocked_categories": "",
    "enterprise.require_tool_allowlist": False,
    "enterprise.tool_allowlist": "",
    "enterprise.max_cost_usd_per_query": 0.0,

    "knowledge.enable_substrate": True,
    "knowledge.auto_ingest_evidence": True,
    "knowledge.substrate_path": str(CONFIG_DIR / "knowledge" / "substrate.json"),
    "knowledge.schema_monitor_enabled": False,

    "memory.enabled": True,
    "memory.user_profile_enabled": True,
    "memory.wiki_enabled": True,
    "memory.graph_enabled": True,
    "memory.default_cookbook": "biomed-research",
    "memory.global_cookbook": "second-brain",
    "memory.memory_char_limit": 2200,
    "memory.user_char_limit": 1375,
    "memory.wiki_toc_max_chars": 1800,
    "memory.write_approval": False,
    "memory.graph_branch_on_write": False,
    "memory.distiller.mode": "hybrid",
    "memory.distiller.provider": "auto",
    "memory.distiller.model": "auto",
    "memory.distiller.openai_profile_id": "",
    "memory.distiller.defer_on_local_gpu": True,
    "memory.distiller.max_input_tokens": 48000,
    "memory.embeddings.provider": "none",
    "memory.embeddings.model": "",
    "memory.embeddings.profile_id": "",

    "ops.base_dir": str(CONFIG_DIR / "ops"),
    "install.uv_flavor": None,
}
