import unittest

from pydantic_ai.messages import ModelResponse, TextPart, ToolCallPart
from pydantic_ai.models.function import FunctionModel

from planner import draft_plan


class PlannerTest(unittest.IsolatedAsyncioTestCase):
    async def test_real_planning_tool_with_offline_model(self):
        steps = ["Read the selected report", "Draft a summary"]

        def respond(messages, info):
            if len(messages) == 1:
                tool = next(t for t in info.function_tools if t.name.endswith("write_plan"))
                return ModelResponse(parts=[ToolCallPart(tool.name, {"items": [{"content": s} for s in steps]})])
            return ModelResponse(parts=[TextPart("Plan drafted.")])

        self.assertEqual(await draft_plan("Summarize my selected report", FunctionModel(respond)), steps)

    async def test_prose_cannot_claim_execution(self):
        model = FunctionModel(lambda messages, info: ModelResponse(parts=[TextPart("Everything finished.")]))
        with self.assertRaises(ValueError):
            await draft_plan("Organize my reports", model)
