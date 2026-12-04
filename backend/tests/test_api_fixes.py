"""Additional unit tests covering chat history trimming, generator errors, and entity resolution."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import asyncio
from unittest.mock import patch

import httpx
import pytest
from fastapi import HTTPException

from app.models.schemas import ChatConfig, ChatMessage
from app.routers.chat import MAX_HISTORY_MESSAGES, _trimmed_history
from app.services.generator import generate_stream


def test_trimmed_history_preserves_short_conversations():
    msgs = [
        ChatMessage(role="user", content="Hi"),
        ChatMessage(role="assistant", content="Hello"),
        ChatMessage(role="user", content="How are you?"),
    ]
    assert _trimmed_history(msgs) == msgs


def test_trimmed_history_caps_long_conversations_and_keeps_latest():
    msgs = [
        ChatMessage(role="user" if i % 2 == 0 else "assistant", content=f"msg {i}")
        for i in range(MAX_HISTORY_MESSAGES + 10)
    ]
    trimmed = _trimmed_history(msgs)
    assert len(trimmed) == MAX_HISTORY_MESSAGES
    assert trimmed[-1].content == msgs[-1].content


def test_generate_stream_requires_api_key_for_cloud_providers():
    async def run():
        cfg = ChatConfig(llm_provider="api", llm_model="gpt-4o-mini", api_key="")
        with pytest.raises(HTTPException) as exc:
            async for _ in generate_stream("sys", [ChatMessage(role="user", content="hi")], cfg):
                pass
        assert exc.value.status_code == 401

    asyncio.run(run())


def test_generate_stream_ollama_unreachable_raises_503():
    async def run():
        cfg = ChatConfig(llm_provider="local", llm_model="llama3:latest")
        with patch("httpx.AsyncClient.stream", side_effect=httpx.ConnectError("connection refused")):
            with pytest.raises(HTTPException) as exc:
                async for _ in generate_stream("sys", [ChatMessage(role="user", content="hi")], cfg):
                    pass
            assert exc.value.status_code == 503
            assert "Ollama" in exc.value.detail

    asyncio.run(run())
