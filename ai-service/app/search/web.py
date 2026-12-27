from __future__ import annotations

import html
import logging
import re
from typing import Any

import httpx

logger = logging.getLogger("ai_service.search")

_TAG_RE = re.compile(r"<[^>]+>")
_DDG_TITLE_RE = re.compile(r'class="result__a"[^>]*>(.*?)</a>', re.DOTALL)
_DDG_SNIPPET_RE = re.compile(
    r'class="result__snippet"[^>]*>(.*?)</(?:a|div|span)>',
    re.DOTALL,
)
_USER_AGENT = "Mozilla/5.0 (compatible; ProctoraAI/1.0)"


def _clean_html_text(raw: str, max_chars: int = 280) -> str:
    text = _TAG_RE.sub(" ", html.unescape(raw))
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) > max_chars:
        return text[: max_chars - 3] + "..."
    return text


async def _search_tavily(
    client: httpx.AsyncClient,
    query: str,
    api_key: str,
    max_results: int,
) -> list[dict[str, str]]:
    resp = await client.post(
        "https://api.tavily.com/search",
        json={
            "api_key": api_key,
            "query": query,
            "search_depth": "basic",
            "max_results": max_results,
            "include_answer": True,
        },
    )
    if resp.status_code != 200:
        logger.warning("web_search provider=tavily status=%d", resp.status_code)
        return []
    data = resp.json()
    results: list[dict[str, str]] = []
    answer = str(data.get("answer") or "").strip()
    if answer:
        results.append({"title": "Summary", "snippet": answer[:280]})
    for item in data.get("results") or []:
        title = str(item.get("title") or "").strip()
        content = str(item.get("content") or "").strip()[:280]
        if title or content:
            results.append({"title": title, "snippet": content})
        if len(results) >= max_results:
            break
    return results


async def _search_duckduckgo_html(
    client: httpx.AsyncClient,
    query: str,
    max_results: int,
) -> list[dict[str, str]]:
    resp = await client.get(
        "https://html.duckduckgo.com/html/",
        params={"q": query},
        headers={"User-Agent": _USER_AGENT},
    )
    if resp.status_code != 200:
        logger.warning("web_search provider=ddg_html status=%d", resp.status_code)
        return []
    titles = _DDG_TITLE_RE.findall(resp.text)
    snippets = _DDG_SNIPPET_RE.findall(resp.text)
    results: list[dict[str, str]] = []
    for idx in range(min(max_results, max(len(titles), len(snippets)))):
        title = _clean_html_text(titles[idx], 120) if idx < len(titles) else ""
        snippet = _clean_html_text(snippets[idx], 280) if idx < len(snippets) else ""
        if snippet or title:
            results.append({"title": title, "snippet": snippet})
    return results


async def _search_wikipedia_and_ia(
    client: httpx.AsyncClient,
    query: str,
    max_results: int,
) -> list[dict[str, str]]:
    results: list[dict[str, str]] = []
    try:
        ia = await client.get(
            "https://api.duckduckgo.com/",
            params={"q": query, "format": "json", "no_html": 1, "skip_disambig": 1},
            headers={"User-Agent": "ProctoraAI/1.0"},
        )
        if ia.status_code == 200:
            data: dict[str, Any] = ia.json()
            answer = str(data.get("Answer") or data.get("AbstractText") or "").strip()
            heading = str(data.get("Heading") or "DuckDuckGo").strip()
            if answer:
                results.append({"title": heading[:120], "snippet": answer[:280]})
    except httpx.HTTPError:
        pass

    try:
        wiki = await client.get(
            "https://en.wikipedia.org/w/api.php",
            params={
                "action": "query",
                "list": "search",
                "srsearch": query,
                "format": "json",
                "srlimit": max(1, max_results - len(results)),
            },
            headers={"User-Agent": "ProctoraAI/1.0"},
        )
        if wiki.status_code == 200:
            for item in (wiki.json().get("query") or {}).get("search", []):
                title = str(item.get("title") or "").strip()
                snippet = _clean_html_text(str(item.get("snippet") or ""), 280)
                if snippet or title:
                    results.append({"title": title[:120], "snippet": snippet})
                if len(results) >= max_results:
                    break
    except httpx.HTTPError:
        pass

    return results[:max_results]


async def search_web(
    query: str,
    *,
    timeout_ms: int = 8000,
    tavily_api_key: str | None = None,
    max_results: int = 5,
) -> list[dict[str, str]]:
    """Run a bounded async web search and return compact title/snippet pairs."""
    cleaned = re.sub(r"\s+", " ", query).strip()
    if not cleaned:
        return []

    timeout = httpx.Timeout(max(2.0, timeout_ms / 1000.0))
    async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
        if tavily_api_key and tavily_api_key.strip():
            try:
                tavily_res = await _search_tavily(
                    client, cleaned, tavily_api_key.strip(), max_results
                )
                if tavily_res:
                    logger.info("web_search provider=tavily count=%d", len(tavily_res))
                    return tavily_res
            except httpx.HTTPError as exc:
                logger.warning("web_search provider=tavily err=%s", type(exc).__name__)

        try:
            ddg_res = await _search_duckduckgo_html(client, cleaned, max_results)
            if ddg_res:
                logger.info("web_search provider=ddg_html count=%d", len(ddg_res))
                return ddg_res
        except httpx.HTTPError as exc:
            logger.warning("web_search provider=ddg_html err=%s", type(exc).__name__)

        fallback_res = await _search_wikipedia_and_ia(client, cleaned, max_results)
        logger.info("web_search provider=fallback count=%d", len(fallback_res))
        return fallback_res
