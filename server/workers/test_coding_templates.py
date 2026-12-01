import asyncio
import unittest

from pydantic_ai.exceptions import UnexpectedModelBehavior
from pydantic_ai.messages import ModelResponse, ToolCallPart
from pydantic_ai.models.function import FunctionModel

from coding_templates import propose_coding_work


class CodingTemplateTest(unittest.IsolatedAsyncioTestCase):
    async def test_templates_have_distinct_instructions_and_share_a_typed_output(self):
        for template, fragment in (
            ("implementation", "smallest workable change"),
            ("review", "maintainability concerns"),
        ):
            with self.subTest(template=template):
                def respond(messages, info):
                    self.assertIn(fragment, info.model_request_parameters.instruction_parts[0].content)
                    self.assertEqual(info.function_tools, [])
                    return ModelResponse(parts=[ToolCallPart("submit_proposal", {
                        "objective": "Validate the timer restart behavior",
                        "steps": ["Inspect how the timer deadline is saved"],
                        "validation": ["Check the existing restart fixture"],
                    })])

                result = await propose_coding_work(template, "Check the timer logic.", FunctionModel(respond))
                self.assertEqual(result.steps, ("Inspect how the timer deadline is saved",))

    async def test_refuses_overlong_and_execution_claim_fields(self):
        def respond(messages, info):
            return ModelResponse(parts=[ToolCallPart("submit_proposal", {
                "objective": "Timer update",
                "steps": ["x"] * 7,
                "validation": ["Reopen the same timer"],
                "executed": True,
            })])

        with self.assertRaises(UnexpectedModelBehavior):
            await propose_coding_work("review", "Check this timer.", FunctionModel(respond))

    async def test_caller_can_cancel_an_inflight_proposal(self):
        started = asyncio.Event()

        async def respond(messages, info):
            started.set()
            await asyncio.Future()

        task = asyncio.create_task(propose_coding_work("review", "Plan a review.", FunctionModel(respond)))
        await asyncio.wait_for(started.wait(), 2)
        task.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await task
