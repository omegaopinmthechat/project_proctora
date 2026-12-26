from __future__ import annotations

import random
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
    validate_proctoring,
    validate_quiz_draft,
    validate_timing,
)
from app.schemas.plan import DraftEdit, QuestionInput, SettingsPatch, TurnPlan
from app.schemas.state import (
    AgentState,
    OptionDraft,
    Pending,
    QuestionDraft,
    QuizDraft,
)
from app.templates import replies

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
) -> tuple[list[OptionDraft], list[int]]:
    rng = random.Random(f"{turn_id}:{q_index}")
    correct_set = set(examiner_correct)
    combined: list[tuple[OptionDraft, bool]] = [
        (OptionDraft(text=t, ai=False), idx in correct_set)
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


def make_create_flow_node(
    *,
    llm_client: GeminiLlmClient,
    max_calls: int,
    max_questions: int,
    token_cap: int,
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
            if has_existing and not plan.settings:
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
            draft = QuizDraft()
            mode = "create"
            pending_qs = []
            if plan.settings:
                draft, err_msg = _apply_settings_patch(draft, plan.settings)
                if err_msg:
                    return {"mode": mode, "draft": draft.model_dump(), "reply": err_msg, "ui": []}
            if plan.questions:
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
            if plan.intent == "give_settings" and not plan.questions:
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
                return {
                    "reply": "Tell me which question or option number you'd like to change.",
                    "ui": [],
                }
            draft, err_msg = _apply_edits(draft, plan.edits)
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
            return _build_draft_review_response(draft, mode, turn_id)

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
                    if opt.ai:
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
        if plan.intent in ("give_questions", "create_quiz"):
            has_pending_answers = bool(
                pending_qs
                and (
                    plan.question_totals is not None
                    or plan.multi_confirm is not None
                    or plan.questions
                )
            )
            if not plan.questions and not has_pending_answers:
                return {"reply": replies.CANT_WRITE_QUESTIONS, "ui": []}

            working: list[dict[str, Any]] = []
            for p in pending_qs:
                working.append(dict(p))

            if plan.question_totals:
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

            batch_notice = ""
            incoming = list(plan.questions or [])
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
                    and not c_prompt_low
                    and not working[0].get("correct_known")
                ):
                    target_w = working[0]

                if target_w is not None:
                    for ct in q_in.correct_texts:
                        norm_c = normalize_whitespace(ct).lower()
                        for o_idx, o_txt in enumerate(target_w["options"]):
                            if o_txt.lower() == norm_c and o_idx not in target_w["correct"]:
                                target_w["correct"].append(o_idx)
                    for letter in q_in.correct_letters:
                        li = _letter_index(letter)
                        if (
                            li is not None
                            and 0 <= li < len(target_w["options"])
                            and li not in target_w["correct"]
                        ):
                            target_w["correct"].append(li)
                    for o_idx, o_obj in enumerate(q_in.options):
                        if (
                            o_obj.is_correct
                            and o_idx < len(target_w["options"])
                            and o_idx not in target_w["correct"]
                        ):
                            target_w["correct"].append(o_idx)
                    if target_w["correct"]:
                        target_w["correct_known"] = True
                        if len(target_w["correct"]) == 1 and target_w.get("type") is None:
                            target_w["type"] = "single_choice"
                    if q_in.total_options is not None:
                        target_w["total_options"] = q_in.total_options
                    if q_in.type is not None:
                        target_w["type"] = q_in.type
                    continue
                working.append(c_in)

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

        return {"reply": replies.HELP, "ui": replies.greeting_blocks()}

    return create_flow
