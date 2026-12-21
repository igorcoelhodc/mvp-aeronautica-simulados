#!/usr/bin/env python3
"""
Validador automatizado do Aero Design System (Fatia 27):
1. Verifica integridade sintática (balanceamento de chaves) de frontend/css/*.css.
2. Faz parse real das custom properties em frontend/css/theme.css (:root e html[data-theme="*"])
   e valida sincronia 1:1 (zero drift) contra frontend/design-tokens.json, theme-init.js e theme.js.
3. Calcula contraste WCAG 2.1 AA (texto >= 4.5:1, UI/focus >= 3.0:1) diretamente dos valores CSS nos 5 temas.
4. Audita Zero CDN, CSP estrita (inline_scripts=0, inline_handlers=0, innerHTML=0),
   ausência de cores hardcoded/fontes <12px nos arquivos migrados e preservação de contratos data-tour.
"""

from __future__ import annotations

import glob
import json
import pathlib
import re
import sys
from typing import Dict, List, Tuple

ROOT = pathlib.Path(__file__).resolve().parent.parent
TOKENS_PATH = ROOT / "frontend" / "design-tokens.json"
THEME_CSS_PATH = ROOT / "frontend" / "css" / "theme.css"
FONTS_CSS_PATH = ROOT / "frontend" / "css" / "fonts.css"
THEME_INIT_JS_PATH = ROOT / "frontend" / "js" / "theme-init.js"
THEME_JS_PATH = ROOT / "frontend" / "js" / "theme.js"

MIGRATED_FILES_27A = [
    "frontend/offline.html",
    "frontend/privacidade.html",
    "frontend/termos.html",
    "frontend/js/theme-init.js",
    "frontend/js/theme.js",
    "frontend/js/navbar.js",
    "frontend/js/footer.js",
    "frontend/js/icons.js",
    "frontend/js/pagination.js",
    "frontend/js/tour.js",
    "frontend/sw.js",
]


def strip_css_comments(css: str) -> str:
    return re.sub(r"/\*.*?\*/", "", css, flags=re.S)


def check_css_braces(path: pathlib.Path, errors: List[str]) -> str:
    raw = path.read_text(encoding="utf-8")
    clean = strip_css_comments(raw)
    depth = 0
    for idx, ch in enumerate(clean):
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth < 0:
                line_no = clean[:idx].count("\n") + 1
                errors.append(f"{path.relative_to(ROOT)}: chave '}}' órfã por volta da linha {line_no}")
                return clean
    if depth != 0:
        errors.append(f"{path.relative_to(ROOT)}: desbalanceamento de chaves CSS (saldo={depth})")
    return clean


def parse_css_custom_props(clean_css: str) -> Dict[str, Dict[str, str]]:
    """Extrai propriedades --* de blocos top-level :root e html[data-theme="..."]."""
    blocks: Dict[str, Dict[str, str]] = {}
    i = 0
    n = len(clean_css)
    while i < n:
        brace_open = clean_css.find("{", i)
        if brace_open == -1:
            break
        selector = clean_css[i:brace_open].strip()
        depth = 1
        j = brace_open + 1
        while j < n and depth > 0:
            if clean_css[j] == "{":
                depth += 1
            elif clean_css[j] == "}":
                depth -= 1
            j += 1
        body = clean_css[brace_open + 1 : j - 1]
        i = j

        if selector.startswith("@"):
            continue

        props: Dict[str, str] = {}
        for decl in body.split(";"):
            decl = decl.strip()
            if not decl.startswith("--") or ":" not in decl:
                continue
            k, v = decl.split(":", 1)
            props[k.strip()] = " ".join(v.strip().split())

        if not props:
            continue

        for sel_part in [s.strip() for s in selector.split(",")]:
            blocks.setdefault(sel_part, {}).update(props)
    return blocks


def resolve_var(val: str, scope: Dict[str, str], depth: int = 0) -> str:
    if depth > 8 or "var(" not in val:
        return val
    m = re.fullmatch(r"var\(\s*(--[a-zA-Z0-9_-]+)(?:\s*,\s*([^)]+))?\s*\)", val.strip())
    if not m:
        return val
    ref_name = m.group(1)
    fallback = m.group(2).strip() if m.group(2) else val
    target = scope.get(ref_name, fallback)
    return resolve_var(target, scope, depth + 1)


def parse_rgba(color_str: str, bg_rgb: Tuple[int, int, int] = (255, 255, 255)) -> Tuple[int, int, int]:
    c = color_str.strip()
    if c.startswith("#"):
        h = c[1:]
        if len(h) == 3:
            h = "".join(ch * 2 for ch in h)
        if len(h) != 6:
            raise ValueError(f"Hex inválido: {color_str}")
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))
    m = re.match(r"rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)", c)
    if m:
        r, g, b = int(m.group(1)), int(m.group(2)), int(m.group(3))
        a = float(m.group(4)) if m.group(4) is not None else 1.0
        return (
            round(r * a + bg_rgb[0] * (1.0 - a)),
            round(g * a + bg_rgb[1] * (1.0 - a)),
            round(b * a + bg_rgb[2] * (1.0 - a)),
        )
    raise ValueError(f"Formato de cor não suportado: {color_str}")


def rel_luminance(rgb: Tuple[int, int, int]) -> float:
    def channel(v: int) -> float:
        s = v / 255.0
        return s / 12.92 if s <= 0.04045 else ((s + 0.055) / 1.055) ** 2.4

    return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2])


def contrast_ratio(fg_str: str, bg_str: str, base_rgb: Tuple[int, int, int]) -> float:
    bg = parse_rgba(bg_str, base_rgb)
    fg = parse_rgba(fg_str, bg)
    l1, l2 = rel_luminance(fg), rel_luminance(bg)
    if l1 < l2:
        l1, l2 = l2, l1
    return (l1 + 0.05) / (l2 + 0.05)


def normalize_token_val(v: str) -> str:
    return " ".join(str(v).strip().split())


def main() -> int:
    errors: List[str] = []

    if not TOKENS_PATH.exists():
        print(f"FAIL: arquivo ausente {TOKENS_PATH}", file=sys.stderr)
        return 1

    tokens = json.loads(TOKENS_PATH.read_text(encoding="utf-8"))
    clean_theme_css = check_css_braces(THEME_CSS_PATH, errors)
    check_css_braces(FONTS_CSS_PATH, errors)

    css_blocks = parse_css_custom_props(clean_theme_css)
    root_props = css_blocks.get(":root", {})
    if not root_props:
        errors.append("Bloco :root não encontrado em frontend/css/theme.css")

    # 1. Validação 1:1 dos primitivos CSS em :root
    for group_name, group_dict in tokens.get("primitives", {}).items():
        if group_name == "breakpoints":
            continue
        for var_name, expected_val in group_dict.items():
            if not var_name.startswith("--"):
                continue
            actual_val = root_props.get(var_name)
            if actual_val is None:
                errors.append(f"Drift primitivo: {var_name} ausente em :root de theme.css")
            elif normalize_token_val(actual_val) != normalize_token_val(expected_val):
                errors.append(
                    f"Drift primitivo em {var_name}: JSON={expected_val!r} vs CSS={actual_val!r}"
                )

    # 2. Validação 1:1 dos 5 temas + Contraste WCAG 2.1 AA a partir dos valores reais de theme.css
    theme_init_txt = THEME_INIT_JS_PATH.read_text(encoding="utf-8")
    theme_js_txt = THEME_JS_PATH.read_text(encoding="utf-8")

    theme_summaries: List[str] = []
    for slug, t_meta in tokens.get("themes", {}).items():
        selector = ":root" if slug == "padrao" else f'html[data-theme="{slug}"]'
        block = css_blocks.get(selector)
        if not block:
            errors.append(f"Seletor de tema {selector!r} ausente em frontend/css/theme.css")
            continue

        merged_scope = dict(root_props)
        merged_scope.update(block)
        resolved = {k: resolve_var(v, merged_scope) for k, v in merged_scope.items()}

        expected_vars: Dict[str, str] = t_meta.get("cssVars", {})
        for var_name, exp_val in expected_vars.items():
            css_raw = block.get(var_name)
            if css_raw is None:
                errors.append(f"[{slug}] Variável {var_name} ausente no bloco {selector} de theme.css")
                continue
            if normalize_token_val(css_raw) != normalize_token_val(exp_val):
                errors.append(
                    f"[{slug}] Drift em {var_name}: JSON={exp_val!r} vs CSS={css_raw!r}"
                )

        # Verifica sincronia de themeColor em theme-init.js e theme.js
        theme_color = t_meta.get("themeColor", "")
        if theme_color and theme_color.lower() not in theme_init_txt.lower():
            errors.append(f"[{slug}] themeColor {theme_color} ausente em frontend/js/theme-init.js")
        if theme_color and theme_color.lower() not in theme_js_txt.lower():
            errors.append(f"[{slug}] themeColor {theme_color} ausente em frontend/js/theme.js")

        base_rgb = parse_rgba(resolved["--aero-bg-surface"])
        pairs = [
            ("text-primary / bg-canvas", "--aero-text-primary", "--aero-bg-canvas", 4.5),
            ("text-primary / bg-surface", "--aero-text-primary", "--aero-bg-surface", 4.5),
            ("text-primary / bg-elevated", "--aero-text-primary", "--aero-bg-elevated", 4.5),
            ("text-primary / bg-muted", "--aero-text-primary", "--aero-bg-muted", 4.5),
            ("text-secondary / bg-canvas", "--aero-text-secondary", "--aero-bg-canvas", 4.5),
            ("text-secondary / bg-surface", "--aero-text-secondary", "--aero-bg-surface", 4.5),
            ("text-secondary / bg-muted", "--aero-text-secondary", "--aero-bg-muted", 4.5),
            ("text-muted / bg-canvas", "--aero-text-muted", "--aero-bg-canvas", 4.5),
            ("text-muted / bg-surface", "--aero-text-muted", "--aero-bg-surface", 4.5),
            ("text-muted / bg-muted", "--aero-text-muted", "--aero-bg-muted", 4.5),
            ("btn-primary", "--aero-on-primary", "--aero-primary", 4.5),
            ("btn-primary:hover", "--aero-on-primary", "--aero-primary-hover", 4.5),
            ("btn-accent", "--aero-on-accent", "--aero-accent", 4.5),
            ("btn-accent:hover", "--aero-on-accent", "--aero-accent-hover", 4.5),
            ("primary-ink / bg-surface", "--aero-primary-ink", "--aero-bg-surface", 4.5),
            ("badge-active (primary-ink / primary-soft)", "--aero-primary-ink", "--aero-primary-soft", 4.5),
            ("accent-ink / bg-surface", "--aero-accent-ink", "--aero-bg-surface", 4.5),
            ("badge-accent (accent-ink / accent-soft)", "--aero-accent-ink", "--aero-accent-soft", 4.5),
            ("signal-nominal / nominal-bg", "--aero-signal-nominal", "--aero-signal-nominal-bg", 4.5),
            ("signal-caution / caution-bg", "--aero-signal-caution", "--aero-signal-caution-bg", 4.5),
            ("signal-warning / warning-bg", "--aero-signal-warning", "--aero-signal-warning-bg", 4.5),
            ("signal-target / target-bg", "--aero-signal-target", "--aero-signal-target-bg", 4.5),
            ("nominal-solid", "--aero-on-nominal-solid", "--aero-nominal-solid", 4.5),
            ("danger-solid", "--aero-on-danger-solid", "--aero-danger-solid", 4.5),
            ("danger-solid:hover", "--aero-on-danger-solid", "--aero-danger-solid-hover", 4.5),
            ("footer-text / footer-bg", "--aero-footer-text", "--aero-footer-bg", 4.5),
            ("footer-muted / footer-bg", "--aero-footer-muted", "--aero-footer-bg", 4.5),
            ("focus-ring / bg-canvas", "--aero-primary", "--aero-bg-canvas", 3.0),
            ("focus-ring / bg-surface", "--aero-primary", "--aero-bg-surface", 3.0),
        ]

        min_text_ratio = 999.0
        min_ui_ratio = 999.0
        for label, fg_key, bg_key, threshold in pairs:
            ratio = contrast_ratio(resolved[fg_key], resolved[bg_key], base_rgb)
            if threshold >= 4.5:
                min_text_ratio = min(min_text_ratio, ratio)
            else:
                min_ui_ratio = min(min_ui_ratio, ratio)
            if ratio < threshold:
                errors.append(
                    f"[{slug}] Contraste insuficiente em {label}: {ratio:.2f}:1 (< {threshold:.1f}:1) "
                    f"({resolved[fg_key]} sobre {resolved[bg_key]})"
                )

        theme_summaries.append(
            f"{slug} (min_text={min_text_ratio:.2f}:1, min_ui={min_ui_ratio:.2f}:1)"
        )

    # 3. Auditoria Zero CDN / CSP / innerHTML em todo o frontend
    html_files = sorted(glob.glob(str(ROOT / "frontend" / "*.html")))
    js_files = sorted(glob.glob(str(ROOT / "frontend" / "js" / "*.js"))) + [
        str(ROOT / "frontend" / "sw.js")
    ]

    for hpath in html_files:
        txt = pathlib.Path(hpath).read_text(encoding="utf-8")
        rel = pathlib.Path(hpath).relative_to(ROOT)
        for m in re.finditer(r"<script\b([^>]*)>", txt, re.I):
            if "src=" not in m.group(1).lower():
                errors.append(f"{rel}: <script> inline proibido pela CSP")
        if re.search(r"\son[a-z]+\s*=", txt, re.I):
            errors.append(f"{rel}: handler inline on*= proibido pela CSP")
        for url in re.findall(r"https?://[^\s\"'<>]+", txt, re.I):
            if "www.w3.org" not in url:
                errors.append(f"{rel}: URL externa proibida (Zero CDN): {url}")

    for jpath in js_files:
        txt = pathlib.Path(jpath).read_text(encoding="utf-8")
        rel = pathlib.Path(jpath).relative_to(ROOT)
        if re.search(r"\binnerHTML\b", txt):
            errors.append(f"{rel}: uso proibido de innerHTML")
        for url in re.findall(r"https?://[^\s\"'<>]+", txt, re.I):
            if "www.w3.org" not in url:
                errors.append(f"{rel}: URL externa proibida (Zero CDN): {url}")

    # 4. Checagem estrita de cores hardcoded e fontes <12px em todo o frontend (HTML + JS + SW)
    hardcoded_re = re.compile(
        r"(?:\b(?:bg|text|border|ring)-(?:white|black|slate|gray|zinc|blue|sky|cyan|emerald|green|amber|yellow|orange|red|rose)(?:-\d+)?(?:/\d+)?\b"
        r"|\b(?:bg|text|border)-carbon(?:/\d+)?\b"
        r"|\b(?:bg|text|border)-\[#[0-9a-fA-F]{3,8}\])"
    )
    sub12_re = re.compile(r"text-\[(?:8|9|10|11)px\]")

    all_frontend_files = [pathlib.Path(p) for p in (html_files + js_files)]
    for fpath in all_frontend_files:
        rel_str = str(fpath.relative_to(ROOT))
        txt = fpath.read_text(encoding="utf-8")
        hc = hardcoded_re.findall(txt)
        if hc:
            errors.append(f"{rel_str}: cores hardcoded encontradas: {sorted(set(hc))}")
        sf = sub12_re.findall(txt)
        if sf:
            errors.append(f"{rel_str}: fontes <12px encontradas: {sorted(set(sf))}")

    # 5. Contratos obrigatórios preservados
    navbar_txt = (ROOT / "frontend" / "js" / "navbar.js").read_text(encoding="utf-8")
    for token in ("nav-estudos", "menu-aparencia", "./estudos.html", "'Deck'"):
        if token not in navbar_txt:
            errors.append(f"frontend/js/navbar.js: contrato '{token}' ausente")

    footer_txt = (ROOT / "frontend" / "js" / "footer.js").read_text(encoding="utf-8")
    if "createFooterLink('./estudos.html', 'Deck')" not in footer_txt:
        errors.append("frontend/js/footer.js: link isolado deve usar 'Deck'")

    estudos_txt = (ROOT / "frontend" / "estudos.html").read_text(encoding="utf-8")
    for token in (
        "<title>Deck | Aeronáutica Simulados</title>",
        'data-tour="estudos-filtros"',
        'data-tour="estudos-card"',
        "Errei",
        "Quase",
        "Sei",
        "Meus Decks",
        "Decks da Comunidade",
    ):
        if token not in estudos_txt:
            errors.append(f"frontend/estudos.html: contrato '{token}' ausente")

    admin_txt = (ROOT / "frontend" / "admin.html").read_text(encoding="utf-8")
    if "Métricas &amp; Saúde" not in admin_txt and "Métricas & Saúde" not in admin_txt:
        errors.append("frontend/admin.html: contrato 'Métricas & Saúde' ausente")

    # 6. Regra 35 — Cascata CSS: nenhuma primitiva (.aero-*, .btn, .badge, .feedback-banner)
    # pode declarar `display:` (exceto `none`) fora de :where(...) ou @media quando usada com hidden/*:hidden
    coexisting_hidden_classes = set()
    hidden_tok_re = re.compile(r"^(?:sm:|md:|lg:|xl:)?hidden$")
    class_attr_re = re.compile(r"""(?:class=|className\s*=)\s*["'`]([^"'`]+)["'`]""")
    for fpath in all_frontend_files:
        txt = fpath.read_text(encoding="utf-8")
        for m in class_attr_re.finditer(txt):
            toks = m.group(1).split()
            if any(hidden_tok_re.match(t) for t in toks):
                for t in toks:
                    if t.startswith("aero-") or t in ("btn", "badge", "feedback-banner"):
                        coexisting_hidden_classes.add(t)

    for m in re.finditer(r"([^{}]+)\{([^{}]*display\s*:[^{}]+)\}", clean_theme_css, re.S):
        sel = " ".join(m.group(1).strip().split())
        disp_m = re.search(r"display\s*:\s*([^;]+)", m.group(2))
        if not disp_m:
            continue
        disp_val = disp_m.group(1).strip().lower()
        if disp_val == "none" or sel.startswith("@") or sel.startswith(":where("):
            continue
        sel_classes = set(re.findall(r"\.([a-zA-Z0-9_-]+)", sel))
        # Ignora seletores de estado explícito (ex.: .is-open, [data-...]) e seletores responsivos dedicados
        if any(c in coexisting_hidden_classes for c in sel_classes) and ".hidden" not in sel:
            errors.append(
                f"frontend/css/theme.css: seletor {sel!r} declara 'display: {disp_val}' sem :where(...) e colide com hidden/*:hidden"
            )

    if errors:
        print("FAIL — check-design-tokens encontrou problemas:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print("PASS — Design tokens 1:1 sincronizados (JSON <-> CSS), WCAG AA aprovado e CSP íntegra.")
    print("  Temas verificados:", ", ".join(theme_summaries))
    print(f"  Arquivos frontend auditados (zero cores hardcoded / zero <12px): {len(all_frontend_files)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
