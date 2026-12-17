---
name: frontend-design
description: "Extend the existing interface and verify consistency on mobile, desktop and whiteboards."
license: Apache-2.0
---

Read [project rules](../../../AGENTS.md) and the relevant section of the [architecture map](../../../docs/ARCHITECTURE.md) before applying this workflow. Local project rules govern all examples and references.

# Frontend Design

Start with the closest existing screen. Inspect its renderer, HTML, CSS classes, icons,
spacing, menu placement, focus and back behavior. Reuse its controls and interaction
patterns. Add CSS only for a demonstrated gap. Propose a redesign only when requested
or when a concrete usability issue warrants it.

1. Ground the design in the subject and user context: AÖL students on mobile phones, teachers on large interactive whiteboards (Akıllı Tahta), or printed booklet outputs.
2. Preserve the existing palette and typography using CSS custom properties (`base.css`, appearance themes) before adding new styles.
3. Structure visual hierarchy around content semantics: questions, choices, explanations and actions have distinct weights. Spend visual boldness in one focal area; keep surrounding controls quiet.
4. Keep micro-interactions and motion purposeful: animate only `transform` and `opacity` in response to user actions (selecting, revealing, expanding). Avoid unsolicited bouncing or staggered scroll fades.
5. Respect modular CSS rules: keep styles under `src/styles/`, observe the 300-line file limit using component imports, and ensure dark/light theme tokens and print styles stay intact.
6. Review with the project's [web-design-guidelines](../web-design-guidelines/SKILL.md) before finalizing.

Compare the result with the reference screen in a real browser on mobile and desktop. Check whiteboard and print when affected. Report any unverified views.
