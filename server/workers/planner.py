"""Draft-only planner. The Windows executor owns approval and dispatch."""

import asyncio

from pydantic_ai import Agent, UsageLimits
from pydantic_ai.models import Model
from pydantic_ai_harness import Planning
from pydantic_ai_harness.planning import InMemoryPlanStore


async def draft_plan(request: str, model: Model) -> list[str]:
    if not isinstance(request, str) or not request.strip() or len(request) > 6000:
        raise ValueError("Supply a bounded task description.")
    store = InMemoryPlanStore()
    agent = Agent(
        model,
        capabilities=[Planning(store=store)],
        instructions="Draft one to six pending steps using write_plan. The desktop reviews each proposed action.",
    )
    async with asyncio.timeout(30):
        await agent.run(request, usage_limits=UsageLimits(request_limit=5, tool_calls_limit=6))
    items = await store.get_items()
    if not 1 <= len(items) <= 6 or any(
        item.status.value != "pending" or not 1 <= len(item.content.strip()) <= 240
        for item in items
    ):
        raise ValueError("The model did not return a bounded pending plan.")
    return [item.content.strip() for item in items]
