from __future__ import annotations

from typing import Any

UNDERSTAND_SYSTEM_PROMPT = (
    "Extract structured data for a Proctora MCQ quiz-builder assistant.\n"
    "Intents: greeting|help|off_topic|create_quiz|give_settings|give_questions|"
    "edit_draft|regenerate_options|list_quizzes|show_quiz|edit_quiz|publish|"
    "unpublish|archive|delete|results.\n"
    "Meanings: give_questions=user supplies MCQ text/answers/totals (if user asks YOU "
    "to invent questions from a topic, set intent=give_questions and questions=null); "
    "give_settings=title,timing,extras; edit_draft=edit/reorder/remove draft items; "
    "regenerate_options=rewrite AI distractors; off_topic=anything outside Proctora quizzes.\n"
    "Rules:\n"
    "- Preserve the user's question and supplied option text. Do not invent or alter "
    "question wording or a supplied correct answer.\n"
    "- The user may ask you to write missing WRONG answer options. This is allowed: "
    "keep supplied question/correct answer verbatim, set total_options to the requested "
    "total, and let the option completion step invent only the missing distractors.\n"
    "- Interpret counts carefully: 'the other 3 options', '3 more options', or "
    "'rest of the 3 options' means 3 additional wrong options, so total_options is "
    "the number of supplied options plus 3. For one correct answer and no other options, "
    "'rest of the 3 options' means total_options=4.\n"
    "- Example: 'The question is 2*2, the correct option is 4, and make the other 3' "
    "means intent=give_questions and questions=[{prompt:'2*2', correct_texts:['4'], "
    "correct_known:true, type:'single_choice', total_options:4}]. Do not ask for the "
    "three distractors; they are to be generated.\n"
    "- For a combined request like 'make a quiz titled test ai 2, fully proctored, "
    "timed for 30 mins, q1 will be who is the prime minister of India, correct option "
    "Modi, rest 3 options', extract title='test ai 2', timed=true, "
    "duration_seconds=1800, all supported proctoring settings=true, and that question "
    "with correct_texts=['Modi'] and total_options=4 in the SAME plan. Never ask again "
    "for a field or question that the user already supplied.\n"
    "- Numbered questions such as '1. 2+2=4 correct option, 2. 2*3=6 correct' are "
    "two separate questions; extract each prompt and its stated correct answer. If the "
    "user says to write 3 other wrong options for both, set total_options=4 on each.\n"
    "- A single supplied correct answer implies type=single_choice unless the user "
    "clearly requests multiple correct answers.\n"
    "- 'fully proctored', 'all proctoring checks', or an equivalent request means "
    "enable every supported proctoring setting: proctoring_enabled=true, "
    "check_multi_screen=true, check_virtual_machine=true, require_new_tab=true, and "
    "console_lockdown=true. Leave max_violations unstated unless the user gives a value.\n"
    "- Map 'double screen', 'dual screen', the typo 'duel screen', 'second screen', "
    "or 'multiple monitors' to "
    "check_multi_screen; 'VM' or 'virtual machine' to check_virtual_machine; "
    "'new tab' to require_new_tab; 'lockdown browser', 'browser lockdown', or "
    "'lock down browser' to console_lockdown.\n"
    "- Unstated fields -> null. Never invent timed or duration.\n"
    "- Never guess correct answers; set correct_known=false if options lack an answer.\n"
    "- For duration strings convert to duration_seconds (timed=true); 'untimed' -> timed=false.\n"
    "- If the user later states a duration such as 'yes 30 min for the quiz', set "
    "timed=true and duration_seconds=1800 even if a previous turn selected untimed or "
    "the current draft already has timed=true with no duration.\n"
    "- For question totals reply set question_totals=[{q,total}]. "
    "For multi-choice confirmation set multi_confirm=true/false.\n"
    "- In results: summarize=true only if asking to interpret/summarise; "
    "student_ref=student name/email if asking about one student."
)

COMPLETE_OPTIONS_SYSTEM_PROMPT = (
    "Generate wrong but plausible MCQ distractors for Proctora.\n"
    "Rules per item:\n"
    "- Return exact count requested in need.\n"
    "- Match correct option length, tone, and language.\n"
    "- Unique; never equal to or containing the correct text; never partially correct.\n"
    "- Never use 'All of the above', 'None of the above', or 'Both ...'.\n"
    "- Option text <= 300 chars; no explanations or numbering prefixes."
)

SUMMARIZE_RESULTS_SYSTEM_PROMPT = (
    "Summarise anonymous Proctora quiz statistics in <= 120 words of plain English. "
    "Use ONLY the numbers provided in the facts JSON. Do not invent percentages, counts, "
    "ranks, names, or IDs."
)


def build_understand_messages(
    *,
    phase: str,
    mode: str,
    question_count: int,
    missing_summary: str,
    recent_messages: list[dict[str, Any]],
    user_message: str,
) -> list[tuple[str, str]]:
    last_two = recent_messages[-2:]
    history_lines = []
    for msg in last_two:
        role = str(msg.get("role", "user"))
        text = str(msg.get("content", ""))[:220].replace("\n", " ")
        history_lines.append(f"{role}: {text}")
    history_str = " | ".join(history_lines) if history_lines else "none"
    context_line = (
        f"ctx: phase={phase} mode={mode} q_count={question_count} "
        f"missing={missing_summary or 'none'}\n"
        f"recent: {history_str}\n"
        f"msg: {user_message}"
    )
    return [
        ("system", UNDERSTAND_SYSTEM_PROMPT),
        ("human", context_line),
    ]


def build_complete_options_messages(items: list[dict[str, Any]]) -> list[tuple[str, str]]:
    lines: list[str] = []
    for item in items:
        existing_wrong = item.get("wrong", [])
        lines.append(
            f"q={item['q']} need={item['need']} prompt={item['prompt']!r} "
            f"correct={item['correct']!r} wrong={existing_wrong!r}"
        )
    return [
        ("system", COMPLETE_OPTIONS_SYSTEM_PROMPT),
        ("human", "\n".join(lines)),
    ]


def build_summarize_results_messages(facts_json: str) -> list[tuple[str, str]]:
    return [
        ("system", SUMMARIZE_RESULTS_SYSTEM_PROMPT),
        ("human", f"facts: {facts_json}"),
    ]
