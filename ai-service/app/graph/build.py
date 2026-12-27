from __future__ import annotations

from typing import Any

from langgraph.graph import END, START, StateGraph

from app.api_client.client import BackendApiClient
from app.config import Settings
from app.graph.nodes.action import make_handle_action_node
from app.graph.nodes.create_flow import make_create_flow_node
from app.graph.nodes.guard import make_guard_node
from app.graph.nodes.manage_flow import make_manage_flow_node
from app.graph.nodes.persist import make_persist_state_node
from app.graph.nodes.respond import respond_canned, respond_finalize
from app.graph.nodes.results_flow import make_results_flow_node
from app.graph.nodes.understand import make_understand_node
from app.graph.routing import route_after_action, route_after_guard, route_intent
from app.llm.client import GeminiLlmClient
from app.schemas.api import TurnLimits
from app.schemas.state import AgentState


def build_agent_graph(
    *,
    settings: Settings,
    api_client: BackendApiClient,
    llm_client: GeminiLlmClient,
    bearer_token: str,
    limits: TurnLimits,
    server_now: str,
) -> Any:
    max_calls = min(limits.maxLlmCalls, settings.max_llm_calls_per_turn)
    max_questions = min(limits.maxQuestionsPerTurn, settings.max_questions_per_turn)
    token_cap = limits.turnTokenCap

    builder = StateGraph(AgentState)
    builder.add_node("guard_input", make_guard_node(limits.maxMessageChars))
    builder.add_node(
        "handle_action",
        make_handle_action_node(api_client=api_client, bearer_token=bearer_token),
    )
    builder.add_node(
        "understand",
        make_understand_node(llm_client, max_calls=max_calls, token_cap=token_cap),
    )
    builder.add_node("respond_canned", respond_canned)
    builder.add_node(
        "create_flow",
        make_create_flow_node(
            llm_client=llm_client,
            api_client=api_client,
            max_calls=max_calls,
            max_questions=max_questions,
            token_cap=token_cap,
            server_now=server_now,
            web_search_enabled=settings.web_search_enabled,
            web_search_timeout_ms=settings.web_search_timeout_ms,
            tavily_api_key=settings.tavily_api_key,
        ),
    )
    builder.add_node(
        "manage_flow",
        make_manage_flow_node(
            api_client=api_client,
            bearer_token=bearer_token,
        ),
    )
    builder.add_node(
        "results_flow",
        make_results_flow_node(
            api_client=api_client,
            llm_client=llm_client,
            bearer_token=bearer_token,
            max_calls=max_calls,
            token_cap=token_cap,
        ),
    )
    builder.add_node("respond", respond_finalize)
    builder.add_node(
        "persist_state",
        make_persist_state_node(recent_messages_kept=settings.recent_messages_kept),
    )

    builder.add_edge(START, "guard_input")
    builder.add_conditional_edges(
        "guard_input",
        route_after_guard,
        {
            "respond": "respond",
            "handle_action": "handle_action",
            "respond_canned": "respond_canned",
            "understand": "understand",
        },
    )
    builder.add_conditional_edges(
        "handle_action",
        route_after_action,
        {
            "respond": "respond",
            "respond_canned": "respond_canned",
            "create_flow": "create_flow",
            "manage_flow": "manage_flow",
            "results_flow": "results_flow",
        },
    )
    builder.add_conditional_edges(
        "understand",
        route_intent,
        {
            "respond": "respond",
            "respond_canned": "respond_canned",
            "create_flow": "create_flow",
            "manage_flow": "manage_flow",
            "results_flow": "results_flow",
        },
    )
    builder.add_edge("respond_canned", "respond")
    builder.add_edge("create_flow", "respond")
    builder.add_edge("manage_flow", "respond")
    builder.add_edge("results_flow", "respond")
    builder.add_edge("respond", "persist_state")
    builder.add_edge("persist_state", END)

    return builder.compile()
