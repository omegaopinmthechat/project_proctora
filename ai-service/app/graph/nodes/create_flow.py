from __future__ import annotations

import asyncio
import random
import re
from typing import Any

from app.llm.budgets import TurnBudgetExceededError
from app.llm.client import GeminiLlmClient, ModelCallError, ModelRateLimitedError
from app.rules.quiz_rules import (
    AI_MAX_DRAFT_QUESTIONS,
    MULTI_MIN_OPTIONS,
    OPTION_MAX_CHARS,
    OPTIONS_MAX,
    OPTIONS_MIN,
    is_forbidden_ai_option,
    normalize_whitespace,
    validate_option_text_unique,
    validate_proctoring,
    validate_quiz_draft,
    validate_timing,
)
from app.schemas.plan import (
    DraftEdit,
    QuestionInput,
    QuestionRequestInput,
    SettingsPatch,
    TurnPlan,
)
from app.schemas.state import (
    AgentState,
    OptionDraft,
    Pending,
    QuestionDraft,
    QuizDraft,
)
from app.search import search_web
from app.templates import replies

_WEB_LOOKUP_RE = re.compile(
    r"\b(?:"
    r"find\s+(?:it\s+)?(?:from\s+|on\s+|using\s+)?(?:the\s+)?(?:internet|web|online|google)"
    r"|search\s+(?:it\s+)?(?:on\s+|from\s+)?(?:the\s+)?(?:internet|web|online|google)"
    r"|look\s+(?:it|them|this|that|the\s+answers?)\s+up(?:\s+online)?"
    r"|find\s+(?:the\s+)?(?:correct\s+)?(?:ans(?:wer)?s?|options?)"
    r"|google\s+(?:it|that|them|this|for\s+me)"
    r"|check\s+(?:the\s+)?(?:internet|web|online)"
    r")\b",
    flags=re.IGNORECASE,
)


_REPLACE_INSTRUCTION_RE = re.compile(
    r"^(?:no\s+)?(?:please\s+)?(?:change|replace|swap|give|suggest|make|generate|pick|write)\b"
    r".*\b(?:another|other|different|new)\s+question\b"
    r"|^(?:another|different|new)\s+question$",
    flags=re.IGNORECASE,
)


def _is_web_lookup_request(text: str) -> bool:
    return bool(text and _WEB_LOOKUP_RE.search(text))


def _is_replace_instruction_text(text: str) -> bool:
    cleaned = normalize_whitespace(text)
    return bool(cleaned and _REPLACE_INSTRUCTION_RE.search(cleaned))

_LETTER_TO_IDX = {chr(ord("a") + i): i for i in range(12)}


def _apply_settings_patch(draft: QuizDraft, patch: SettingsPatch) -> tuple[QuizDraft, str | None]:
    updated = draft.model_copy(deep=True)
    if patch.title is not None:
        cleaned_title = normalize_whitespace(patch.title)
        if not cleaned_title:
            return draft, "Quiz title cannot be empty."
        updated.title = cleaned_title
    if patch.description is not None:
        updated.description = patch.description.strip()
    if patch.topic is not None:
        updated.topic = normalize_whitespace(patch.topic)
    if patch.subtopics is not None:
        updated.subtopics = [normalize_whitespace(s) for s in patch.subtopics if s.strip()]
    if patch.difficulty is not None:
        updated.difficulty = patch.difficulty
    if patch.timed is not None:
        updated.timed = patch.timed
        if patch.timed is False:
            updated.duration_seconds = None
    if patch.duration_seconds is not None:
        updated.timed = True
        updated.duration_seconds = patch.duration_seconds
        timing_errs = validate_timing(updated)
        if timing_errs:
            return draft, timing_errs[0]
    if patch.opens_at is not None:
        updated.opens_at = patch.opens_at
    if patch.closes_at is not None:
        updated.closes_at = patch.closes_at
    if patch.max_attempts is not None:
        if patch.max_attempts < 1:
            return draft, "Max attempts must be at least 1."
        updated.max_attempts = patch.max_attempts
    if patch.shuffle_questions is not None:
        updated.shuffle_questions = patch.shuffle_questions
    if patch.shuffle_options is not None:
        updated.shuffle_options = patch.shuffle_options
    if patch.result_display is not None:
        updated.result_display = patch.result_display
    if patch.listed_publicly is not None:
        updated.listed_publicly = patch.listed_publicly
    if patch.allowed_domains is not None:
        updated.allowed_domains = [d.strip().lower() for d in patch.allowed_domains if d.strip()]
    if patch.allowed_emails is not None:
        updated.allowed_emails = [e.strip().lower() for e in patch.allowed_emails if e.strip()]

    proctor = dict(updated.proctoring)
    changed_proctor = False
    if patch.proctoring_enabled is not None:
        proctor["proctoringEnabled"] = patch.proctoring_enabled
        if patch.proctoring_enabled and "maxViolations" not in proctor:
            proctor["maxViolations"] = 3
        changed_proctor = True
    if patch.max_violations is not None:
        proctor["maxViolations"] = patch.max_violations
        changed_proctor = True
    if patch.check_multi_screen is not None:
        proctor["checkMultiScreen"] = patch.check_multi_screen
        changed_proctor = True
    if patch.check_virtual_machine is not None:
        proctor["checkVirtualMachine"] = patch.check_virtual_machine
        changed_proctor = True
    if patch.require_new_tab is not None:
        proctor["requireNewTab"] = patch.require_new_tab
        changed_proctor = True
    if patch.console_lockdown is not None:
        proctor["consoleLockdown"] = patch.console_lockdown
        changed_proctor = True

    if changed_proctor:
        p_errs = validate_proctoring(proctor)
        if p_errs:
            return draft, p_errs[0]
        updated.proctoring = proctor

    return updated, None


def _next_settings_prompt(draft: QuizDraft) -> tuple[str, list[dict[str, Any]], str]:
    if not normalize_whitespace(draft.title or ""):
        return replies.ASK_TITLE, [], "settings"
    if draft.timed is None:
        return (
            replies.ASK_TIMING,
            [replies.quick_replies_block([("Untimed", "text", "untimed")])],
            "settings",
        )
    if draft.timed and draft.duration_seconds is None:
        return "How long should the quiz be (e.g. 30 minutes)?", [], "settings"
    if not draft.questions:
        return (
            f"{replies.OFFER_EXTRAS}\n\n{replies.ASK_QUESTIONS}",
            [
                replies.quick_replies_block(
                    [
                        ("Set difficulty/shuffle", "text", "extras_info"),
                        ("Proctoring options", "text", "extras_proctor"),
                    ]
                )
            ],
            "questions",
        )
    return "", [], "questions"


def _letter_index(token: str) -> int | None:
    cleaned = token.strip().lower().rstrip(".")
    return _LETTER_TO_IDX.get(cleaned)


def _extract_candidate(q_in: QuestionInput) -> dict[str, Any]:
    prompt = normalize_whitespace(q_in.prompt)
    opts = [
        {"text": normalize_whitespace(o.text), "is_correct": o.is_correct}
        for o in q_in.options
        if normalize_whitespace(o.text)
    ]

    correct_idxs: set[int] = {
        idx for idx, o in enumerate(opts) if o.get("is_correct") is True
    }
    for letter in q_in.correct_letters:
        li = _letter_index(letter)
        if li is not None and 0 <= li < len(opts):
            correct_idxs.add(li)

    existing_norm = [str(o["text"]).lower() for o in opts]
    for ctext in q_in.correct_texts:
        norm_c = normalize_whitespace(ctext)
        if not norm_c:
            continue
        low_c = norm_c.lower()
        if low_c in existing_norm:
            correct_idxs.add(existing_norm.index(low_c))
        else:
            opts.append({"text": norm_c, "is_correct": True})
            existing_norm.append(low_c)
            correct_idxs.add(len(opts) - 1)

    q_type = q_in.type
    if len(correct_idxs) == 1 and q_type is None and opts:
        q_type = "single_choice"

    return {
        "prompt": prompt,
        "options": [o["text"] for o in opts],
        "correct": sorted(correct_idxs),
        "correct_known": q_in.correct_known and len(correct_idxs) > 0,
        "find_correct": q_in.find_correct,
        "ai_indices": [],
        "type": q_type,
        "total_options": q_in.total_options,
        "points": q_in.points,
    }


def _place_options_seeded(
    examiner_texts: list[str],
    examiner_correct: list[int],
    ai_texts: list[str],
    *,
    turn_id: str,
    q_index: int,
    ai_base_indices: set[int] | None = None,
) -> tuple[list[OptionDraft], list[int]]:
    rng = random.Random(f"{turn_id}:{q_index}")
    correct_set = set(examiner_correct)
    ai_set = ai_base_indices or set()
    combined: list[tuple[OptionDraft, bool]] = [
        (OptionDraft(text=t, ai=(idx in ai_set)), idx in correct_set)
        for idx, t in enumerate(examiner_texts)
    ]
    for ai_text in ai_texts:
        pos = rng.randint(0, len(combined))
        combined.insert(pos, (OptionDraft(text=ai_text, ai=True), False))

    final_options = [pair[0] for pair in combined]
    final_correct = [idx for idx, pair in enumerate(combined) if pair[1]]
    return final_options, final_correct


def _validate_generated_list(
    generated: list[str],
    *,
    need: int,
    existing_texts: list[str],
    correct_texts: list[str],
) -> list[str] | None:
    if len(generated) != need:
        return None
    seen = {normalize_whitespace(t).lower() for t in existing_texts}
    correct_lows = [normalize_whitespace(t).lower() for t in correct_texts]
    cleaned: list[str] = []
    for raw in generated:
        text = normalize_whitespace(raw)
        if not text or len(text) > OPTION_MAX_CHARS:
            return None
        if is_forbidden_ai_option(text):
            return None
        low = text.lower()
        if low in seen:
            return None
        for c_low in correct_lows:
            if low == c_low or (len(c_low) >= 4 and c_low in low):
                return None
        seen.add(low)
        cleaned.append(text)
    return cleaned


async def _complete_needed_options(
    *,
    candidates: list[dict[str, Any]],
    llm_client: GeminiLlmClient,
    usage: dict[str, Any],
    max_calls: int,
    token_cap: int,
) -> tuple[dict[int, list[str]], list[int], dict[str, Any], dict[str, str] | None]:
    items_for_llm: list[dict[str, Any]] = []
    for idx, cand in enumerate(candidates):
        total = cand.get("total_options")
        opts: list[str] = cand["options"]
        if total is None:
            continue
        need = total - len(opts)
        if need <= 0:
            continue
        c_idxs = set(cand["correct"])
        items_for_llm.append(
            {
                "q": idx + 1,
                "need": need,
                "prompt": cand["prompt"],
                "correct": [opts[i] for i in cand["correct"] if 0 <= i < len(opts)],
                "wrong": [t for i, t in enumerate(opts) if i not in c_idxs],
            }
        )

    if not items_for_llm:
        return {}, [], usage, None

    generated_by_idx: dict[int, list[str]] = {}
    pending_items = list(items_for_llm)
    current_usage = dict(usage)

    for _attempt in range(2):
        if not pending_items:
            break
        try:
            out, current_usage = await llm_client.complete_options(
                items=pending_items,
                usage=current_usage,
                max_calls=max_calls,
                token_cap=token_cap,
            )
        except ModelRateLimitedError as exc:
            return {}, [], current_usage, {"code": "MODEL_RATE_LIMITED", "message": str(exc)}
        except ModelCallError as exc:
            return {}, [], current_usage, {"code": "MODEL_ERROR", "message": str(exc)}
        except TurnBudgetExceededError as exc:
            return {}, [], current_usage, {"code": "TURN_TOKEN_CAP", "message": exc.message}

        out_map = {item.q: item.options for item in out.items}
        still_bad: list[dict[str, Any]] = []
        for req_item in pending_items:
            idx = int(req_item["q"]) - 1
            cand = candidates[idx]
            opts = cand["options"]
            c_texts = [opts[i] for i in cand["correct"] if 0 <= i < len(opts)]
            valid = _validate_generated_list(
                out_map.get(int(req_item["q"]), []),
                need=int(req_item["need"]),
                existing_texts=opts,
                correct_texts=c_texts,
            )
            if valid is not None:
                generated_by_idx[idx] = valid
            else:
                still_bad.append(req_item)
        pending_items = still_bad

    failed_indices = [int(item["q"]) - 1 for item in pending_items]
    return generated_by_idx, failed_indices, current_usage, None


def _build_draft_review_response(
    draft: QuizDraft,
    mode: str,
    turn_id: str,
    *,
    prefix: str = "",
) -> dict[str, Any]:
    errors = validate_quiz_draft(draft)
    if errors:
        bullet_list = "\n".join(f"- {e}" for e in errors)
        return {
            "phase": "questions",
            "mode": mode,
            "draft": draft.model_dump(),
            "pending": None,
            "reply": f"{prefix}Please fix these before previewing:\n{bullet_list}",
            "ui": [],
        }

    if mode == "edit":
        pending = Pending(
            id=f"apply:{turn_id}",
            kind="apply_changes",
            summary=replies.CONFIRM_APPLY.format(title=draft.title or "Quiz"),
        )
    else:
        pending = Pending(
            id=f"save:{turn_id}",
            kind="save_draft",
            summary=replies.CONFIRM_SAVE,
        )

    intro = f"{prefix}{replies.PREVIEW_INTRO}".strip()
    return {
        "phase": "review",
        "mode": mode,
        "draft": draft.model_dump(),
        "pending": pending.model_dump(),
        "reply": intro,
        "ui": [
            replies.quiz_preview_block(draft),
            replies.confirm_block(pending.summary, pending.id),
        ],
    }


def _apply_edits(draft: QuizDraft, edits: list[DraftEdit]) -> tuple[QuizDraft, str | None]:
    updated = draft.model_copy(deep=True)
    for edit in edits:
        q_idx = edit.q - 1
        if q_idx < 0 or q_idx >= len(updated.questions):
            return draft, f"Question {edit.q} does not exist in this draft."
        q = updated.questions[q_idx]

        if edit.op == "remove_question":
            updated.questions.pop(q_idx)
            continue

        if edit.op == "move_question":
            if not isinstance(edit.value, int):
                return draft, f"Specify the target position (1-{len(updated.questions)})."
            target_idx = edit.value - 1
            if target_idx < 0 or target_idx >= len(updated.questions):
                return draft, f"Target position {edit.value} is out of range."
            moved = updated.questions.pop(q_idx)
            updated.questions.insert(target_idx, moved)
            continue

        if edit.op == "set_prompt":
            text = normalize_whitespace(str(edit.value or ""))
            if not text:
                return draft, f"Question {edit.q}: prompt cannot be empty."
            q.prompt = text
            continue

        if edit.op == "set_points":
            if edit.value is None:
                pts = 1
            elif isinstance(edit.value, int) and not isinstance(edit.value, bool):
                pts = edit.value
            elif isinstance(edit.value, str):
                try:
                    pts = int(edit.value)
                except ValueError:
                    return draft, f"Question {edit.q}: invalid points value."
            else:
                return draft, f"Question {edit.q}: invalid points value."
            q.points = pts
            continue

        if edit.op == "set_type":
            if edit.value not in ("single_choice", "multi_choice"):
                return draft, f"Question {edit.q}: type must be single_choice or multi_choice."
            q.type = edit.value  # type: ignore[assignment]
            continue

        if edit.op == "set_option":
            opt_idx = _letter_index(edit.opt or "")
            if opt_idx is None or opt_idx < 0 or opt_idx >= len(q.options):
                return draft, f"Question {edit.q}: specify option letter A-L."
            new_text = normalize_whitespace(str(edit.value or ""))
            if not new_text:
                return draft, f"Question {edit.q}: option text cannot be empty."
            # Examiner replacement clears ai highlight (section 5.5).
            q.options[opt_idx] = OptionDraft(text=new_text, ai=False)
            continue

        if edit.op == "add_option":
            if len(q.options) >= OPTIONS_MAX:
                return draft, f"Question {edit.q}: already at the maximum {OPTIONS_MAX} options."
            new_text = normalize_whitespace(str(edit.value or ""))
            if not new_text:
                return draft, f"Question {edit.q}: new option text cannot be empty."
            q.options.append(OptionDraft(text=new_text, ai=False))
            q.total_options = len(q.options)
            continue

        if edit.op == "remove_option":
            opt_idx = _letter_index(edit.opt or "")
            if opt_idx is None or opt_idx < 0 or opt_idx >= len(q.options):
                return draft, f"Question {edit.q}: specify option letter A-L to remove."
            if len(q.options) <= OPTIONS_MIN:
                return draft, f"Question {edit.q}: cannot have fewer than {OPTIONS_MIN} options."
            q.options.pop(opt_idx)
            q.correct = [c - 1 if c > opt_idx else c for c in q.correct if c != opt_idx]
            q.total_options = len(q.options)
            continue

        if edit.op == "set_correct":
            raw_vals = (
                edit.value
                if isinstance(edit.value, list)
                else [s.strip() for s in str(edit.value or "").split(",")]
            )
            new_correct: list[int] = []
            for tok in raw_vals:
                li = _letter_index(str(tok))
                if li is None or li < 0 or li >= len(q.options):
                    return draft, f"Question {edit.q}: invalid correct option '{tok}'."
                if li not in new_correct:
                    new_correct.append(li)
            if not new_correct:
                return draft, f"Question {edit.q}: specify at least one correct option."
            q.correct = sorted(new_correct)
            if (
                len(q.correct) > 1
                and q.type != "multi_choice"
                and len(q.options) >= MULTI_MIN_OPTIONS
            ):
                q.type = "multi_choice"
            elif len(q.correct) == 1 and q.type is None:
                q.type = "single_choice"
            continue

    return updated, None


async def _resolve_web_lookup_answers(
    *,
    working: list[dict[str, Any]],
    llm_client: GeminiLlmClient,
    usage: dict[str, Any],
    max_calls: int,
    token_cap: int,
    web_search_enabled: bool,
    web_search_timeout_ms: int,
    tavily_api_key: str | None,
) -> tuple[dict[str, Any], dict[str, str] | None]:
    targets = [
        w
        for w in working
        if w.get("find_correct") and (not w.get("correct_known") or not w["correct"])
    ]
    if not targets:
        return usage, None

    for w in targets:
        w["find_correct"] = False

    if not web_search_enabled:
        return usage, None

    search_lists = await asyncio.gather(
        *(
            search_web(
                w["prompt"],
                timeout_ms=web_search_timeout_ms,
                tavily_api_key=tavily_api_key,
            )
            for w in targets
        )
    )

    lookup_items: list[dict[str, Any]] = []
    idx_map: dict[int, dict[str, Any]] = {}
    for idx, (w, results) in enumerate(zip(targets, search_lists, strict=True), start=1):
        if not results:
            continue
        idx_map[idx] = w
        lookup_items.append(
            {
                "q": idx,
                "prompt": w["prompt"],
                "options": w["options"],
                "search_results": results,
            }
        )

    if not lookup_items:
        return usage, None

    try:
        out, updated_usage = await llm_client.lookup_answers(
            items=lookup_items,
            usage=usage,
            max_calls=max_calls,
            token_cap=token_cap,
        )
    except ModelRateLimitedError as exc:
        return usage, {"code": "MODEL_RATE_LIMITED", "message": str(exc)}
    except ModelCallError as exc:
        return usage, {"code": "MODEL_ERROR", "message": str(exc)}
    except TurnBudgetExceededError as exc:
        return usage, {"code": "TURN_TOKEN_CAP", "message": exc.message}

    for item in out.items:
        target_item = idx_map.get(item.q)
        if target_item is None or not item.found or not item.correct_answer:
            continue
        clean_ans = normalize_whitespace(item.correct_answer)
        if not clean_ans or len(clean_ans) > OPTION_MAX_CHARS:
            continue
        norm_ans = clean_ans.lower()
        existing_idx = next(
            (i for i, txt in enumerate(target_item["options"]) if txt.lower() == norm_ans),
            None,
        )
        if existing_idx is None:
            existing_idx = len(target_item["options"])
            target_item["options"].append(clean_ans)
            ai_indices = list(target_item.get("ai_indices") or [])
            ai_indices.append(existing_idx)
            target_item["ai_indices"] = ai_indices
        if existing_idx not in target_item["correct"]:
            target_item["correct"].append(existing_idx)
        target_item["correct_known"] = True
        if len(target_item["correct"]) == 1 and target_item.get("type") is None:
            target_item["type"] = "single_choice"

    return updated_usage, None


def _normalize_topic_search_query(topic: str) -> str:
    cleaned = normalize_whitespace(topic)
    if re.fullmatch(r"gk|general\s+knowledge", cleaned, flags=re.IGNORECASE):
        return "world geography science history notable facts"
    expanded = re.sub(r"\bgk\b", "general knowledge", cleaned, flags=re.IGNORECASE)
    return f"{expanded} facts"


async def _generate_questions_from_requests(
    *,
    requests: list[QuestionRequestInput],
    max_questions: int,
    available_slots: int,
    existing_working_len: int,
    llm_client: GeminiLlmClient,
    usage: dict[str, Any],
    max_calls: int,
    token_cap: int,
    web_search_enabled: bool,
    web_search_timeout_ms: int,
    tavily_api_key: str | None,
) -> tuple[list[dict[str, Any]], str | None, dict[str, Any], dict[str, str] | None]:
    slots = max(0, available_slots - existing_working_len)
    if not requests or slots <= 0:
        return [], None, usage, None

    norm_reqs: list[dict[str, Any]] = []
    search_targets: list[tuple[int, str]] = []
    remaining_budget = min(max_questions, slots)

    for req in requests:
        topic = normalize_whitespace(req.topic)
        if not topic or remaining_budget <= 0:
            continue
        if req.points is not None and (req.points < 1 or req.points > 100):
            return [], "Question marks/points must be between 1 and 100.", usage, None

        q_type = req.type or (
            "multi_choice" if (req.correct_count or 0) > 1 else "single_choice"
        )
        total_opts = req.total_options if req.total_options is not None else 4
        if total_opts < OPTIONS_MIN or total_opts > OPTIONS_MAX:
            return (
                [],
                f"Total options must be between {OPTIONS_MIN} and {OPTIONS_MAX}.",
                usage,
                None,
            )
        if q_type == "multi_choice" and total_opts < MULTI_MIN_OPTIONS:
            total_opts = max(MULTI_MIN_OPTIONS, 4)

        if q_type == "single_choice":
            corr_count = 1
        else:
            raw_cc = req.correct_count if req.correct_count is not None else 2
            corr_count = max(1, min(total_opts - 1, raw_cc))

        cnt = min(max(1, req.count), remaining_budget)
        remaining_budget -= cnt

        entry: dict[str, Any] = {
            "topic": topic,
            "count": cnt,
            "type": q_type,
            "correct_count": corr_count,
            "total_options": total_opts,
            "points": req.points,
            "avoid_prompts": [],
            "search_results": [],
        }
        req_idx = len(norm_reqs)
        norm_reqs.append(entry)
        if req.use_web_search and web_search_enabled:
            search_targets.append((req_idx, _normalize_topic_search_query(topic)))

    if not norm_reqs:
        return [], None, usage, None

    if search_targets:
        search_lists = await asyncio.gather(
            *(
                search_web(
                    query,
                    timeout_ms=web_search_timeout_ms,
                    tavily_api_key=tavily_api_key,
                )
                for _idx, query in search_targets
            )
        )
        for (req_idx, _query), results in zip(search_targets, search_lists, strict=True):
            norm_reqs[req_idx]["search_results"] = results

    try:
        out, updated_usage = await llm_client.generate_questions(
            items=norm_reqs,
            usage=usage,
            max_calls=max_calls,
            token_cap=token_cap,
        )
    except ModelRateLimitedError as exc:
        return [], None, usage, {"code": "MODEL_RATE_LIMITED", "message": str(exc)}
    except ModelCallError as exc:
        return [], None, usage, {"code": "MODEL_ERROR", "message": str(exc)}
    except TurnBudgetExceededError as exc:
        return [], None, usage, {"code": "TURN_TOKEN_CAP", "message": exc.message}

    point_schedule: list[int | None] = []
    for req_entry in norm_reqs:
        req_pts: int | None = req_entry["points"]
        req_cnt = int(req_entry["count"])
        point_schedule.extend([req_pts] * req_cnt)

    generated: list[dict[str, Any]] = []
    for idx, q_item in enumerate(out.questions):
        if len(generated) >= min(max_questions, slots):
            break
        clean_prompt = normalize_whitespace(q_item.prompt)
        clean_opts = [normalize_whitespace(opt) for opt in q_item.options]
        if not clean_prompt:
            continue
        if len(clean_opts) < OPTIONS_MIN or len(clean_opts) > OPTIONS_MAX:
            continue
        if any(not o or len(o) > OPTION_MAX_CHARS or is_forbidden_ai_option(o) for o in clean_opts):
            continue
        if not validate_option_text_unique(clean_opts):
            continue

        valid_corr = sorted({c for c in q_item.correct if 0 <= c < len(clean_opts)})
        item_type = q_item.type
        if item_type == "single_choice" and len(valid_corr) != 1:
            continue
        if item_type == "multi_choice":
            if len(clean_opts) < MULTI_MIN_OPTIONS:
                continue
            if len(valid_corr) < 1 or len(valid_corr) > len(clean_opts) - 1:
                continue

        pts = point_schedule[idx] if idx < len(point_schedule) else norm_reqs[0]["points"]
        generated.append(
            {
                "prompt": clean_prompt,
                "options": clean_opts,
                "correct": valid_corr,
                "correct_known": True,
                "find_correct": False,
                "ai_indices": list(range(len(clean_opts))),
                "type": item_type,
                "total_options": len(clean_opts),
                "points": pts,
            }
        )

    return generated, None, updated_usage, None


def make_create_flow_node(
    *,
    llm_client: GeminiLlmClient,
    max_calls: int,
    max_questions: int,
    token_cap: int,
    web_search_enabled: bool = True,
    web_search_timeout_ms: int = 8000,
    tavily_api_key: str | None = None,
    **_: Any,
) -> Any:
    async def create_flow(state: AgentState) -> dict[str, Any]:
        plan_raw = state.get("plan") or {}
        plan = TurnPlan.model_validate(plan_raw)
        draft = QuizDraft.model_validate(state.get("draft") or {})
        mode = state.get("mode", "none")
        pending_qs = list(state.get("pending_questions") or [])
        usage = dict(state.get("usage") or {})
        turn_id = state.get("turn_id", "turn")

        # 1. Start new quiz draft (ask discard confirmation if non-empty draft active)
        if plan.intent == "create_quiz":
            has_existing = (mode in ("create", "edit")) and (
                bool(draft.title) or bool(draft.questions) or bool(pending_qs)
            )
            if (
                has_existing
                and not plan.settings
                and (plan.questions or plan.question_requests)
                and not draft.questions
            ):
                # Continuing draft setup with the initial batch of questions.
                pass
            elif has_existing and not plan.settings:
                pending = Pending(
                    id=f"discard:{turn_id}",
                    kind="discard_draft",
                    summary=replies.CONFIRM_DISCARD,
                )
                return {
                    "pending": pending.model_dump(),
                    "reply": replies.CONFIRM_DISCARD,
                    "ui": [replies.confirm_block(pending.summary, pending.id)],
                }
            else:
                draft = QuizDraft()
                mode = "create"
                pending_qs = []
                if plan.settings:
                    draft, err_msg = _apply_settings_patch(draft, plan.settings)
                    if err_msg:
                        return {
                            "mode": mode,
                            "draft": draft.model_dump(),
                            "reply": err_msg,
                            "ui": [],
                        }
            if plan.questions or plan.question_requests:
                # Fall through into question ingestion below!
                pass
            else:
                msg, ui, next_phase = _next_settings_prompt(draft)
                return {
                    "phase": next_phase,
                    "mode": mode,
                    "draft": draft.model_dump(),
                    "pending_questions": [],
                    "reply": msg,
                    "ui": ui,
                }

        if mode == "none":
            mode = "create"

        # 2. Apply settings if present
        if plan.settings is not None:
            draft, err_msg = _apply_settings_patch(draft, plan.settings)
            if err_msg:
                return {"draft": draft.model_dump(), "reply": err_msg, "ui": []}
            if (
                plan.intent == "give_settings"
                and not plan.questions
                and not plan.question_requests
            ):
                if draft.questions and not pending_qs and draft.title and draft.timed is not None:
                    return _build_draft_review_response(
                        draft,
                        mode,
                        turn_id,
                        prefix="Settings updated.\n\n",
                    )
                msg, ui, next_phase = _next_settings_prompt(draft)
                return {
                    "phase": next_phase,
                    "mode": mode,
                    "draft": draft.model_dump(),
                    "reply": f"Settings updated. {msg}".strip(),
                    "ui": ui,
                }

        # 3. Edit draft operations
        if plan.intent == "edit_draft":
            if not draft.questions:
                return {"reply": replies.ASK_QUESTIONS, "ui": []}
            if not plan.edits:
                user_edit_msg = normalize_whitespace(str(state.get("user_message") or ""))
                if _is_replace_instruction_text(user_edit_msg):
                    plan.edits = [DraftEdit(op="replace_question", q=1, value=None)]
                else:
                    return {
                        "reply": "Tell me which question or option number you'd like to change.",
                        "ui": [],
                    }

            normalized_edits: list[DraftEdit] = []
            for e in plan.edits:
                if e.op == "set_prompt" and _is_replace_instruction_text(str(e.value or "")):
                    normalized_edits.append(
                        DraftEdit(op="replace_question", q=e.q, value=None)
                    )
                else:
                    normalized_edits.append(e)

            replace_edits = [e for e in normalized_edits if e.op == "replace_question"]
            standard_edits = [e for e in normalized_edits if e.op != "replace_question"]

            if standard_edits:
                draft, err_msg = _apply_edits(draft, standard_edits)
                if err_msg:
                    return {"reply": err_msg, "ui": []}
                if not draft.questions:
                    return {
                        "phase": "questions",
                        "mode": mode,
                        "draft": draft.model_dump(),
                        "pending": None,
                        "reply": "Removed that question. Send more questions whenever ready.",
                        "ui": [],
                    }

            if replace_edits:
                avoid_list = [q.prompt for q in draft.questions if q.prompt]
                replace_payloads: list[dict[str, Any]] = []
                replace_indices: list[int] = []
                for e in replace_edits:
                    q_idx = e.q - 1
                    if q_idx < 0 or q_idx >= len(draft.questions):
                        return {
                            "reply": f"Question {e.q} does not exist (1-{len(draft.questions)}).",
                            "ui": [],
                        }
                    target_q = draft.questions[q_idx]
                    raw_hint = normalize_whitespace(str(e.value or ""))
                    if _is_replace_instruction_text(raw_hint):
                        raw_hint = ""
                    topic = (
                        raw_hint
                        or (draft.topic or "").strip()
                        or "world geography science history notable facts"
                    )
                    q_type = target_q.type or "single_choice"
                    total_opts = max(
                        MULTI_MIN_OPTIONS if q_type == "multi_choice" else OPTIONS_MIN,
                        len(target_q.options) or 4,
                    )
                    corr_count = (
                        1
                        if q_type == "single_choice"
                        else max(1, min(total_opts - 1, len(target_q.correct) or 2))
                    )
                    replace_indices.append(q_idx)
                    replace_payloads.append(
                        {
                            "topic": topic,
                            "count": 1,
                            "type": q_type,
                            "correct_count": corr_count,
                            "total_options": total_opts,
                            "points": target_q.points,
                            "avoid_prompts": avoid_list,
                            "search_results": [],
                        }
                    )

                if web_search_enabled and replace_payloads:
                    search_lists = await asyncio.gather(
                        *(
                            search_web(
                                _normalize_topic_search_query(item["topic"]),
                                timeout_ms=web_search_timeout_ms,
                                tavily_api_key=tavily_api_key,
                            )
                            for item in replace_payloads
                        )
                    )
                    for item, s_res in zip(replace_payloads, search_lists, strict=True):
                        item["search_results"] = s_res

                try:
                    gen_out, usage = await llm_client.generate_questions(
                        items=replace_payloads,
                        usage=usage,
                        max_calls=max_calls,
                        token_cap=token_cap,
                    )
                except ModelRateLimitedError as exc:
                    return {
                        "usage": usage,
                        "error": {"code": "MODEL_RATE_LIMITED", "message": str(exc)},
                    }
                except ModelCallError as exc:
                    return {
                        "usage": usage,
                        "error": {"code": "MODEL_ERROR", "message": str(exc)},
                    }
                except TurnBudgetExceededError as exc:
                    return {
                        "usage": usage,
                        "error": {"code": "TURN_TOKEN_CAP", "message": exc.message},
                    }

                replaced_any = False
                for pos, q_idx in enumerate(replace_indices):
                    if pos >= len(gen_out.questions):
                        continue
                    q_item = gen_out.questions[pos]
                    clean_prompt = normalize_whitespace(q_item.prompt)
                    clean_opts = [normalize_whitespace(opt) for opt in q_item.options]
                    if (
                        not clean_prompt
                        or clean_prompt.lower() in {a.lower() for a in avoid_list}
                        or len(clean_opts) < OPTIONS_MIN
                        or len(clean_opts) > OPTIONS_MAX
                        or any(
                            not o or len(o) > OPTION_MAX_CHARS or is_forbidden_ai_option(o)
                            for o in clean_opts
                        )
                        or not validate_option_text_unique(clean_opts)
                    ):
                        continue
                    valid_corr = sorted({c for c in q_item.correct if 0 <= c < len(clean_opts)})
                    item_type = q_item.type
                    if item_type == "single_choice" and len(valid_corr) != 1:
                        continue
                    if item_type == "multi_choice" and (
                        len(clean_opts) < MULTI_MIN_OPTIONS
                        or len(valid_corr) < 1
                        or len(valid_corr) > len(clean_opts) - 1
                    ):
                        continue
                    prev_q = draft.questions[q_idx]
                    draft.questions[q_idx] = QuestionDraft(
                        server_id=prev_q.server_id,
                        prompt=clean_prompt,
                        type=item_type,
                        options=[OptionDraft(text=t, ai=True) for t in clean_opts],
                        correct=valid_corr,
                        total_options=len(clean_opts),
                        points=prev_q.points,
                    )
                    replaced_any = True

                if not replaced_any:
                    return {
                        "mode": mode,
                        "draft": draft.model_dump(),
                        "usage": usage,
                        "reply": (
                            "Couldn't generate a replacement question just now. "
                            "Try specifying a topic or sending the question directly."
                        ),
                        "ui": [],
                    }

            res = _build_draft_review_response(draft, mode, turn_id)
            res["usage"] = usage
            return res

        # 4. Regenerate AI options for named questions (or all with AI options)
        if plan.intent == "regenerate_options":
            if not draft.questions:
                return {"reply": replies.ASK_QUESTIONS, "ui": []}
            target_qs = (
                {e.q - 1 for e in plan.edits}
                if plan.edits
                else {
                    i
                    for i, q in enumerate(draft.questions)
                    if any(opt.ai for opt in q.options)
                }
            )
            if not target_qs:
                return {
                    "reply": "None of the current questions have AI-written options to regenerate.",
                    "ui": [],
                }
            regen_cands: list[dict[str, Any]] = []
            regen_map: list[int] = []
            for idx in sorted(target_qs):
                if idx < 0 or idx >= len(draft.questions):
                    continue
                q = draft.questions[idx]
                examiner_texts: list[str] = []
                examiner_correct: list[int] = []
                correct_set = set(q.correct)
                ai_count = 0
                for o_idx, opt in enumerate(q.options):
                    if opt.ai and o_idx not in correct_set:
                        ai_count += 1
                    else:
                        if o_idx in correct_set:
                            examiner_correct.append(len(examiner_texts))
                        examiner_texts.append(opt.text)
                if ai_count == 0:
                    continue
                regen_map.append(idx)
                regen_cands.append(
                    {
                        "prompt": q.prompt,
                        "options": examiner_texts,
                        "correct": examiner_correct,
                        "total_options": len(examiner_texts) + ai_count,
                    }
                )
            gen_map, failed, usage, llm_err = await _complete_needed_options(
                candidates=regen_cands,
                llm_client=llm_client,
                usage=usage,
                max_calls=max_calls,
                token_cap=token_cap,
            )
            if llm_err is not None:
                return {"usage": usage, "error": llm_err}
            for cand_idx, orig_q_idx in enumerate(regen_map):
                if cand_idx in gen_map:
                    cand = regen_cands[cand_idx]
                    new_opts, new_corr = _place_options_seeded(
                        cand["options"],
                        cand["correct"],
                        gen_map[cand_idx],
                        turn_id=turn_id,
                        q_index=orig_q_idx,
                    )
                    draft.questions[orig_q_idx].options = new_opts
                    draft.questions[orig_q_idx].correct = new_corr
            note = (
                "Some AI options could not be validated; please edit them directly.\n\n"
                if failed
                else ""
            )
            res = _build_draft_review_response(draft, mode, turn_id, prefix=note)
            res["usage"] = usage
            return res

        # 5. Question ingestion + resolving pending_questions clarifications
        user_msg_clean = normalize_whitespace(str(state.get("user_message") or ""))
        wants_web_lookup = _is_web_lookup_request(user_msg_clean)
        single_pending_need_correct = (
            len(pending_qs) == 1
            and (
                pending_qs[0].get("reason") == "need_correct"
                or not pending_qs[0].get("correct_known")
            )
            and bool(user_msg_clean)
        )
        pending_lookup_request = (
            bool(pending_qs)
            and wants_web_lookup
            and any(
                p.get("reason") == "need_correct" or not p.get("correct_known")
                for p in pending_qs
            )
        )
        has_gen_requests = bool(plan.question_requests)
        can_consume_direct_correct = (
            single_pending_need_correct
            and not wants_web_lookup
            and plan.settings is None
            and not plan.edits
            and not plan.summarize
            and plan.multi_confirm is None
            and not plan.questions
            and not has_gen_requests
            and plan.intent in ("give_questions", "create_quiz", "off_topic")
        )
        if (
            plan.intent in ("give_questions", "create_quiz")
            or can_consume_direct_correct
            or pending_lookup_request
            or has_gen_requests
        ):
            # A bare numeric answer (e.g. "4") to "which option is correct?" can be
            # misread by the LLM as question_totals; do not treat it as total_options
            # when only need_correct is pending and options/total weren't mentioned.
            ignore_totals_for_direct_correct = (
                single_pending_need_correct
                and not plan.questions
                and not has_gen_requests
                and plan.question_totals is not None
                and pending_qs[0].get("reason") == "need_correct"
                and not re.search(r"\b(?:total|options?)\b", user_msg_clean, flags=re.IGNORECASE)
            )
            has_pending_answers = bool(
                pending_qs
                and (
                    (plan.question_totals is not None and not ignore_totals_for_direct_correct)
                    or plan.multi_confirm is not None
                    or plan.questions
                    or can_consume_direct_correct
                    or pending_lookup_request
                )
            )
            if not plan.questions and not has_pending_answers and not has_gen_requests:
                if draft.questions and not pending_qs:
                    msg, ui, next_phase = _next_settings_prompt(draft)
                    needs_more = (
                        not draft.title
                        or draft.timed is None
                        or (draft.timed and draft.duration_seconds is None)
                    )
                    if msg and needs_more:
                        return {
                            "phase": next_phase,
                            "mode": mode,
                            "draft": draft.model_dump(),
                            "usage": usage,
                            "reply": msg,
                            "ui": ui,
                        }
                    res = _build_draft_review_response(draft, mode, turn_id)
                    res["usage"] = usage
                    return res
                return {"reply": replies.ASK_QUESTIONS, "ui": []}

            working: list[dict[str, Any]] = []
            for p in pending_qs:
                working.append(dict(p))

            if pending_lookup_request:
                for w in working:
                    if w.get("reason") == "need_correct" or not w.get("correct_known"):
                        w["find_correct"] = True

            if plan.question_totals and not ignore_totals_for_direct_correct:
                tot_by_q = {qt.q: qt.total for qt in plan.question_totals}
                for i, w in enumerate(working):
                    if (i + 1) in tot_by_q:
                        w["total_options"] = tot_by_q[i + 1]
                    elif len(working) == 1 and len(tot_by_q) == 1:
                        w["total_options"] = next(iter(tot_by_q.values()))

            if plan.multi_confirm is not None:
                for w in working:
                    if len(w.get("correct", [])) > 1 and w.get("type") is None:
                        w["type"] = "multi_choice" if plan.multi_confirm else "single_choice"

            if can_consume_direct_correct and working:
                target_direct = working[0]
                direct_matched = False
                if target_direct["options"]:
                    # Try option letter(s) or existing option text match
                    tokens = [t.strip() for t in re.split(r"[,;\n]+", user_msg_clean) if t.strip()]
                    if tokens and all(_letter_index(tok) is not None for tok in tokens):
                        for tok in tokens:
                            li = _letter_index(tok)
                            if (
                                li is not None
                                and 0 <= li < len(target_direct["options"])
                                and li not in target_direct["correct"]
                            ):
                                target_direct["correct"].append(li)
                                direct_matched = True
                    if not direct_matched:
                        lower_user = user_msg_clean.lower()
                        for o_idx, o_txt in enumerate(target_direct["options"]):
                            if (
                                o_txt.lower() == lower_user
                                and o_idx not in target_direct["correct"]
                            ):
                                target_direct["correct"].append(o_idx)
                                direct_matched = True
                        if not direct_matched and len(tokens) > 1:
                            for tok in tokens:
                                tok_low = tok.lower()
                                for o_idx, o_txt in enumerate(target_direct["options"]):
                                    if (
                                        o_txt.lower() == tok_low
                                        and o_idx not in target_direct["correct"]
                                    ):
                                        target_direct["correct"].append(o_idx)
                                        direct_matched = True
                if not direct_matched:
                    lower_opts = {o.lower(): i for i, o in enumerate(target_direct["options"])}
                    if user_msg_clean.lower() in lower_opts:
                        idx = lower_opts[user_msg_clean.lower()]
                    else:
                        idx = len(target_direct["options"])
                        target_direct["options"].append(user_msg_clean)
                    if idx not in target_direct["correct"]:
                        target_direct["correct"].append(idx)
                if target_direct["correct"]:
                    target_direct["correct_known"] = True
                    if len(target_direct["correct"]) == 1 and target_direct.get("type") is None:
                        target_direct["type"] = "single_choice"

            batch_notice = ""
            incoming = list(plan.questions or [])
            # If the user only sent a follow-up lookup instruction (e.g. "find it from
            # the internet") with no new question text, ignore echoed recent questions.
            if pending_lookup_request and not re.search(
                r"[?:=]|\b\d+\s*[.)]", user_msg_clean
            ):
                incoming = []
            if len(incoming) > max_questions:
                incoming = incoming[:max_questions]
                batch_notice = (
                    f"Processed the first {max_questions} questions; "
                    "send the remaining questions in your next message.\n\n"
                )

            available_slots = AI_MAX_DRAFT_QUESTIONS - len(draft.questions)
            if len(working) + len(incoming) > available_slots:
                incoming = incoming[: max(0, available_slots - len(working))]
                batch_notice += (
                    f"Draft limit is {AI_MAX_DRAFT_QUESTIONS} questions; "
                    "extra questions were skipped.\n\n"
                )

            for q_in in incoming:
                c_in = _extract_candidate(q_in)
                target_w: dict[str, Any] | None = None
                c_prompt_low = c_in["prompt"].lower()
                for w in working:
                    if c_prompt_low and w["prompt"].lower() == c_prompt_low:
                        target_w = w
                        break
                if (
                    target_w is None
                    and len(working) == 1
                    and not working[0].get("correct_known")
                    and (
                        not c_prompt_low
                        or (
                            len(incoming) == 1
                            and not q_in.correct_texts
                            and not q_in.correct_letters
                            and not q_in.options
                            and q_in.total_options is None
                        )
                    )
                ):
                    target_w = working[0]

                if target_w is not None:
                    if q_in.find_correct:
                        target_w["find_correct"] = True
                    # Merge any newly supplied options first
                    for o_obj in q_in.options:
                        o_text = normalize_whitespace(o_obj.text)
                        if not o_text:
                            continue
                        norm_o = o_text.lower()
                        existing_idx = next(
                            (
                                idx
                                for idx, existing in enumerate(target_w["options"])
                                if existing.lower() == norm_o
                            ),
                            None,
                        )
                        if existing_idx is None:
                            existing_idx = len(target_w["options"])
                            target_w["options"].append(o_text)
                        if o_obj.is_correct and existing_idx not in target_w["correct"]:
                            target_w["correct"].append(existing_idx)

                    correct_texts_to_apply = list(q_in.correct_texts)
                    if (
                        not correct_texts_to_apply
                        and not q_in.correct_letters
                        and not q_in.options
                        and c_prompt_low
                        and target_w["prompt"].lower() != c_prompt_low
                    ):
                        # LLM placed the scalar answer into `prompt` during clarification.
                        correct_texts_to_apply.append(c_in["prompt"])

                    for ct in correct_texts_to_apply:
                        clean_c = normalize_whitespace(ct)
                        if not clean_c:
                            continue
                        norm_c = clean_c.lower()
                        found_idx = next(
                            (
                                o_idx
                                for o_idx, o_txt in enumerate(target_w["options"])
                                if o_txt.lower() == norm_c
                            ),
                            None,
                        )
                        if found_idx is None:
                            found_idx = len(target_w["options"])
                            target_w["options"].append(clean_c)
                        if found_idx not in target_w["correct"]:
                            target_w["correct"].append(found_idx)

                    for letter in q_in.correct_letters:
                        li = _letter_index(letter)
                        if (
                            li is not None
                            and 0 <= li < len(target_w["options"])
                            and li not in target_w["correct"]
                        ):
                            target_w["correct"].append(li)
                    if target_w["correct"]:
                        target_w["correct_known"] = True
                        if len(target_w["correct"]) == 1 and target_w.get("type") is None:
                            target_w["type"] = "single_choice"
                    if q_in.total_options is not None:
                        target_w["total_options"] = q_in.total_options
                    if q_in.type is not None:
                        target_w["type"] = q_in.type
                    continue
                if (
                    pending_qs
                    and c_prompt_low
                    and any(q.prompt.lower() == c_prompt_low for q in draft.questions)
                    and c_prompt_low[:20] not in user_msg_clean.lower()
                ):
                    continue
                working.append(c_in)

            if has_gen_requests:
                gen_qs, gen_err_msg, usage, gen_llm_err = await _generate_questions_from_requests(
                    requests=list(plan.question_requests or []),
                    max_questions=max_questions,
                    available_slots=available_slots,
                    existing_working_len=len(working) + len(incoming),
                    llm_client=llm_client,
                    usage=usage,
                    max_calls=max_calls,
                    token_cap=token_cap,
                    web_search_enabled=web_search_enabled,
                    web_search_timeout_ms=web_search_timeout_ms,
                    tavily_api_key=tavily_api_key,
                )
                if gen_llm_err is not None:
                    return {"usage": usage, "error": gen_llm_err}
                if gen_err_msg is not None:
                    return {
                        "mode": mode,
                        "draft": draft.model_dump(),
                        "usage": usage,
                        "reply": gen_err_msg,
                        "ui": [],
                    }
                if not gen_qs and not working and not incoming:
                    return {
                        "mode": mode,
                        "draft": draft.model_dump(),
                        "usage": usage,
                        "reply": (
                            "Couldn't generate valid questions for that request. "
                            "Please rephrase with the topic and option count."
                        ),
                        "ui": [],
                    }
                working.extend(gen_qs)

            usage, lookup_err = await _resolve_web_lookup_answers(
                working=working,
                llm_client=llm_client,
                usage=usage,
                max_calls=max_calls,
                token_cap=token_cap,
                web_search_enabled=web_search_enabled,
                web_search_timeout_ms=web_search_timeout_ms,
                tavily_api_key=tavily_api_key,
            )
            if lookup_err is not None:
                return {"usage": usage, "error": lookup_err}

            # Classify unresolved vs ready-for-options
            need_correct: list[int] = []
            need_multi: list[int] = []
            need_total: list[int] = []
            ready: list[dict[str, Any]] = []
            unresolved: list[dict[str, Any]] = []

            for w in working:
                opts = w["options"]
                corr = w["correct"]
                if len(opts) >= 2 and (not w.get("correct_known") or len(corr) == 0):
                    w["reason"] = "need_correct"
                    unresolved.append(w)
                    need_correct.append(len(unresolved))
                    continue
                if len(corr) == 0:
                    w["reason"] = "need_correct"
                    unresolved.append(w)
                    need_correct.append(len(unresolved))
                    continue
                if len(corr) > 1 and w.get("type") is None:
                    w["reason"] = "need_multi"
                    unresolved.append(w)
                    need_multi.append(len(unresolved))
                    continue
                if w.get("type") is None:
                    w["type"] = "multi_choice" if len(corr) > 1 else "single_choice"
                if w.get("total_options") is None and len(opts) < 2:
                    w["reason"] = "need_total"
                    unresolved.append(w)
                    need_total.append(len(unresolved))
                    continue
                raw_total = w.get("total_options")
                total = int(raw_total) if raw_total is not None else len(opts)
                min_allowed = MULTI_MIN_OPTIONS if w["type"] == "multi_choice" else OPTIONS_MIN
                if total < min_allowed or total > OPTIONS_MAX or total < len(opts):
                    w["total_options"] = None
                    w["reason"] = "need_total"
                    unresolved.append(w)
                    need_total.append(len(unresolved))
                    continue
                w["total_options"] = total
                ready.append(w)

            gen_map, failed_indices, usage, llm_err = await _complete_needed_options(
                candidates=ready,
                llm_client=llm_client,
                usage=usage,
                max_calls=max_calls,
                token_cap=token_cap,
            )
            if llm_err is not None:
                return {"usage": usage, "error": llm_err}

            manual_needed: list[int] = []
            start_q_idx = len(draft.questions)
            for idx, cand in enumerate(ready):
                need = cand["total_options"] - len(cand["options"])
                if need > 0 and idx in failed_indices:
                    cand["reason"] = "manual_options"
                    unresolved.append(cand)
                    manual_needed.append(len(unresolved))
                    continue
                ai_texts = gen_map.get(idx, []) if need > 0 else []
                final_opts, final_corr = _place_options_seeded(
                    cand["options"],
                    cand["correct"],
                    ai_texts,
                    turn_id=turn_id,
                    q_index=start_q_idx + idx,
                    ai_base_indices=set(cand.get("ai_indices") or []),
                )
                draft.questions.append(
                    QuestionDraft(
                        prompt=cand["prompt"],
                        type=cand["type"],
                        options=final_opts,
                        correct=final_corr,
                        total_options=len(final_opts),
                        points=cand.get("points"),
                    )
                )

            if unresolved:
                lines: list[str] = []
                for idx, u in enumerate(unresolved, start=1):
                    short_p = u["prompt"][:80]
                    reason = u.get("reason")
                    if reason == "need_correct":
                        lines.append(f"{idx}. \"{short_p}\" — which option is correct?")
                    elif reason == "need_multi":
                        lines.append(f"{idx}. \"{short_p}\" — should this be multi-choice?")
                    elif reason == "manual_options":
                        lines.append(
                            f"{idx}. \"{short_p}\" — please write the missing wrong option(s)."
                        )
                    else:
                        min_req = max(
                            OPTIONS_MIN,
                            len(u["options"]),
                            MULTI_MIN_OPTIONS if u.get("type") == "multi_choice" else OPTIONS_MIN,
                        )
                        lines.append(
                            f"{idx}. \"{short_p}\" — how many total options "
                            f"({min_req}-{OPTIONS_MAX})?"
                        )
                prompt_text = batch_notice + "\n".join(lines)
                return {
                    "phase": "questions",
                    "mode": mode,
                    "draft": draft.model_dump(),
                    "pending_questions": unresolved,
                    "usage": usage,
                    "reply": prompt_text,
                    "ui": [],
                }

            # All incoming questions resolved cleanly.
            msg, ui, next_phase = _next_settings_prompt(draft)
            needs_more_settings = (
                not draft.title
                or draft.timed is None
                or (draft.timed and draft.duration_seconds is None)
            )
            if msg and needs_more_settings:
                return {
                    "phase": next_phase,
                    "mode": mode,
                    "draft": draft.model_dump(),
                    "pending_questions": [],
                    "usage": usage,
                    "reply": f"{batch_notice}Added {len(ready)} question(s).\n\n{msg}",
                    "ui": ui,
                }

            res = _build_draft_review_response(draft, mode, turn_id, prefix=batch_notice)
            res["pending_questions"] = []
            res["usage"] = usage
            return res

        if plan.intent == "off_topic":
            return {"reply": replies.OFF_TOPIC, "ui": []}
        return {"reply": replies.HELP, "ui": replies.greeting_blocks()}

    return create_flow
