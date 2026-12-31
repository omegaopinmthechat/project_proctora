from __future__ import annotations

from typing import Any

UNDERSTAND_SYSTEM_PROMPT = (
    "Extract structured data for a Proctora MCQ quiz-builder assistant.\n"
    "Intents: greeting|help|off_topic|create_quiz|give_settings|give_questions|"
    "edit_draft|regenerate_options|list_quizzes|show_quiz|edit_quiz|publish|"
    "unpublish|archive|delete|results.\n"
    "Meanings: give_questions=user supplies MCQ text/answers/totals OR asks YOU to "
    "suggest/generate MCQs from a topic; give_settings=title,timing,extras; "
    "edit_draft=edit/reorder/remove draft items; regenerate_options=rewrite AI distractors; "
    "off_topic=anything outside Proctora quizzes.\n"
    "Rules:\n"
    "- Preserve the user's question and supplied option text. Do not invent or alter "
    "question wording or a supplied correct answer.\n"
    "- The user may ask you to write missing WRONG answer options. This is allowed: "
    "keep supplied question/correct answer verbatim, set total_options to the requested "
    "total, and let the option completion step invent only the missing distractors.\n"
    "- Interpret counts carefully: 'the other 3 options', '3 more options', '3 wrong answers', or "
    "'rest of the 3 options' means 3 additional wrong options, so total_options is "
    "the number of supplied options plus 3 (or 4 when 1 correct answer is supplied/found).\n"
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
    "- Extract marks/points (e.g. '10 marks' -> points=10).\n"
    "- TOPIC GENERATION: When the user asks YOU to suggest/write/generate question(s) from a "
    "topic (e.g. 'suggest 1 question from gk for 10 marks, search the internet, multiple correct "
    "with 2 correct and total 4 options'), populate question_requests=[{topic, count, type, "
    "correct_count, total_options, points, use_web_search}] with intent=create_quiz (if creating "
    "a new quiz) or give_questions. NEVER put generation instructions like 'suggest a question "
    "from gk' inside questions[].prompt. Set use_web_search=true if web lookup requested.\n"
    "- Never guess correct answers on user-supplied questions; set correct_known=false if "
    "options lack an answer. ONLY if the examiner supplies a concrete question and asks you to "
    "find/search its answer (e.g. 'How many states in India: find the correct ans'), put it in "
    "questions with find_correct=true, correct_known=false, and total_options=1+wrong_count.\n"
    "- Treat recent messages strictly as context; never copy unanswered questions from "
    "recent when the current msg didn't send them (e.g. replying 'find it from the internet' "
    "to pending questions should have intent=give_questions and questions=null).\n"
    "- For duration strings convert to duration_seconds (timed=true); 'untimed' -> timed=false.\n"
    "- If the user later states a duration such as 'yes 30 min for the quiz', set "
    "timed=true and duration_seconds=1800 even if a previous turn selected untimed or "
    "the current draft already has timed=true with no duration.\n"
    "- For question totals reply set question_totals=[{q,total}]. "
    "For multi-choice confirmation set multi_confirm=true/false.\n"
    "- In edit_draft: use op='set_prompt' ONLY when the user gives literal new question "
    "text. When the user asks you to swap/change/replace a question with another or different "
    "question (e.g. 'change the question to another question', 'give a different question for "
    "Q1'), use op='replace_question' (put a specific new topic in value if given, else null).\n"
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

LOOKUP_ANSWERS_SYSTEM_PROMPT = (
    "Extract the exact factual correct MCQ answer strictly from the provided web snippets.\n"
    "Rules per item:\n"
    "- Set found=true and give a short, direct correct_answer (<= 300 chars, no explanation) "
    "ONLY if the snippets clearly state the answer.\n"
    "- If existing_options are provided, correct_answer MUST match one existing option "
    "text verbatim.\n"
    "- If snippets do not clearly confirm the answer, set found=false and correct_answer=null."
)

GENERATE_QUESTIONS_SYSTEM_PROMPT = (
    "Generate clear, factually accurate Proctora MCQs matching each request.\n"
    "Rules per generated question:\n"
    "- Match exact count, topic, type ('single_choice' or 'multi_choice'), total_options "
    "(default 4; min 3 for multi_choice; max 12), and exact number of correct indices.\n"
    "- Write concrete, subject-matter exam questions testing real facts or concepts "
    "(e.g. for GK/general knowledge, ask about geography, history, science, awards, "
    "etc. — never meta-questions about the topic name or what quizzes include).\n"
    "- Never repeat or closely paraphrase any question listed in avoid_prompts.\n"
    "- When web_snippets contain concrete topic facts, ground answers in them; "
    "ignore meta-articles describing what trivia/quizzes are.\n"
    "- All options must be unique, <= 300 chars, plausible, unambiguous, and never "
    "'All of the above', 'None of the above', or 'Both ...'.\n"
    "- correct contains 0-based indices into options (1 index for single_choice; "
    "requested count, 1 <= correct < len(options), for multi_choice)."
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
        raw_text = msg.get("content") if msg.get("content") is not None else msg.get("text", "")
        text = str(raw_text)[:450].replace("\n", " ")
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


def build_lookup_answers_messages(items: list[dict[str, Any]]) -> list[tuple[str, str]]:
    lines: list[str] = []
    for item in items:
        snippets = " | ".join(
            f"{r.get('title', '')}: {r.get('snippet', '')}".strip(": ")
            for r in item.get("search_results", [])
        )
        lines.append(
            f"q={item['q']} prompt={item['prompt']!r} "
            f"existing_options={item.get('options', [])!r} "
            f"web_snippets={snippets!r}"
        )
    return [
        ("system", LOOKUP_ANSWERS_SYSTEM_PROMPT),
        ("human", "\n".join(lines)),
    ]


def build_generate_questions_messages(items: list[dict[str, Any]]) -> list[tuple[str, str]]:
    lines: list[str] = []
    for idx, item in enumerate(items, start=1):
        snippets = " | ".join(
            f"{r.get('title', '')}: {r.get('snippet', '')}".strip(": ")
            for r in item.get("search_results", [])
        )
        avoid = item.get("avoid_prompts") or []
        lines.append(
            f"req={idx} topic={item['topic']!r} count={item['count']} "
            f"type={item['type']} correct_count={item['correct_count']} "
            f"total_options={item['total_options']} avoid_prompts={avoid!r} "
            f"web_snippets={snippets!r}"
        )
    return [
        ("system", GENERATE_QUESTIONS_SYSTEM_PROMPT),
        ("human", "\n".join(lines)),
    ]


def build_summarize_results_messages(facts_json: str) -> list[tuple[str, str]]:
    return [
        ("system", SUMMARIZE_RESULTS_SYSTEM_PROMPT),
        ("human", f"facts: {facts_json}"),
    ]
