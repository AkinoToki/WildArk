#!/usr/bin/env python3
"""Validator & Markdown reading-edition compiler for WildArk v2.0 .wa scripts."""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PREFS = {
    "home": "已建成含完好桌椅的住宅",
    "whale": "已解锁候鲸航线",
}
VALID_MODES = {"stage", "over_shoulder", "train_light"}
VALID_ACTORS = {"amiya", "admin", "astra", "hesui", "rivet"}
VALID_POSES = {"idle", "talk", "alert", "downcast", "ponder", "cheer", "radio"}
FORBIDDEN_SPEAKERS = {"你", "PRISM", "博士"}
FORBIDDEN_TERMS = ("塔卫二", "终末地", "穿越", "游戏系统", "原石", "法师")


def parse_wa(path: Path, is_main: bool) -> dict[str, dict]:
    text = path.read_text(encoding="utf-8").strip()
    scenes: dict[str, dict] = {}
    for block in text.split("\n\n"):
        lines = [ln for ln in block.splitlines() if ln.strip()]
        if not lines:
            continue
        header = lines[0]
        assert header.startswith("# "), f"Missing # header: {header}"
        parts = header[2:].split("|")
        key, head = parts[0], parts[1:]
        assert re.fullmatch(r"[a-z0-9_]+", key), f"Invalid scene key: {key}"
        assert key not in scenes, f"Duplicate scene key: {key}"
        expected_head = 3 if is_main else 2
        assert len(head) == expected_head, f"Header mismatch in {key}: {head}"

        parsed_lines = []
        mode = None
        note_count = 0
        for raw in lines[1:]:
            cond = ""
            line = raw
            if line.startswith("?"):
                cond, line = line[1:].split(" ", 1)
            if line.startswith("@"):
                tokens = line[1:].split(" ", 1)
                cmd = tokens[0]
                arg = tokens[1] if len(tokens) > 1 else ""
                if cmd == "mode":
                    assert arg in VALID_MODES, f"Invalid @mode in {key}: {arg}"
                    mode = arg
                elif cmd == "stage":
                    for pair in arg.split():
                        slot, spec = pair.split("=", 1)
                        assert slot in {"left", "center", "right"}, f"Bad slot in {key}: {slot}"
                        actor, pose = spec.split(":", 1)
                        assert actor in VALID_ACTORS, f"Bad actor in {key}: {actor}"
                        assert pose in VALID_POSES, f"Bad pose in {key}: {pose}"
                elif cmd in {"card", "region", "fx", "unlock", "choice"}:
                    pass
                else:
                    raise AssertionError(f"Unknown directive @{cmd} in {key}")
                parsed_lines.append((cond, "@" + cmd, arg))
            elif line.startswith(">"):
                label, target, flag = line[1:].split("|")
                assert re.fullmatch(r"[a-z0-9_]+", target), f"Bad target in {key}: {target}"
                assert re.fullmatch(r"[a-z0-9_]+", flag), f"Bad flag in {key}: {flag}"
                parsed_lines.append((cond, ">", label, target, flag))
            elif line.startswith("!"):
                note_count += 1
                parsed_lines.append((cond, "!", line[1:]))
            elif "｜" in line:
                speaker, content = line.split("｜", 1)
                assert speaker not in FORBIDDEN_SPEAKERS, f"Forbidden speaker {speaker} in {key}"
                for bad in FORBIDDEN_TERMS:
                    assert bad not in content, f"Forbidden canon/4th-wall term '{bad}' in {key}: {content}"
                parsed_lines.append((cond, "dialog", speaker, content))
            else:
                for bad in FORBIDDEN_TERMS:
                    assert bad not in line, f"Forbidden canon/4th-wall term '{bad}' in {key}: {line}"
                parsed_lines.append((cond, "narration", line))

        assert mode is not None, f"Scene {key} missing @mode"
        assert note_count == 1, f"Scene {key} must have exactly 1 implementation note (!), got {note_count}"
        scenes[key] = {"head": head, "mode": mode, "lines": parsed_lines}
    return scenes


def verify_graph(main: dict[str, dict], byways: dict[str, dict]) -> dict:
    all_flags = set(PREFS)
    for sc in main.values():
        for row in sc["lines"]:
            if row[1] == ">":
                assert row[3] in main, f"Missing target scene: {row[3]}"
                all_flags.add(row[4])

    # Verify all condition flags exist
    for sc in list(main.values()) + list(byways.values()):
        for row in sc["lines"]:
            cond = row[0]
            if cond:
                assert cond.lstrip("!") in all_flags, f"Undefined condition flag: {cond}"

    # Verify full graph reachability across preference combos
    for start_prefs in (set(), {"home"}, {"whale"}, {"home", "whale"}):
        reached: set[str] = set()

        def dfs(key: str, active: set[str], visited: set[str]) -> None:
            reached.add(key)
            assert key not in visited, f"Cycle detected at {key}"
            rows = [
                r for r in main[key]["lines"]
                if not r[0] or (r[0].lstrip("!") in active) != r[0].startswith("!")
            ]
            choices = [r for r in rows if r[1] == ">"]
            if key == "a5_epilogue":
                assert not choices, "Epilogue should have no outgoing choices"
                return
            assert choices, f"Dead end at {key}"
            for ch in choices:
                dfs(ch[3], active | {ch[4]}, visited | {key})

        dfs("pro_land", set(start_prefs), set())
        assert "a5_epilogue" in reached, f"Epilogue unreachable for prefs={start_prefs}"
        if start_prefs == {"home", "whale"}:
            missing = set(main) - reached
            assert not missing, f"Unreachable main scenes: {missing}"

    dialog_lines = sum(
        1 for sc in list(main.values()) + list(byways.values())
        for r in sc["lines"] if r[1] in {"dialog", "narration"}
    )
    return {
        "main_scenes": len(main),
        "byway_scenes": len(byways),
        "total_story_lines": dialog_lines,
        "prefs_tested": 4,
    }


if __name__ == "__main__":
    main = parse_wa(ROOT / "MainStory_v2.wa", is_main=True)
    byways = parse_wa(ROOT / "Byways_v2.wa", is_main=False)
    stats = verify_graph(main, byways)
    print(f"OK: {stats['main_scenes']} main scenes, {stats['byway_scenes']} byways, {stats['total_story_lines']} narrative lines — 100% graph & canon checks passed!")
