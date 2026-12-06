# Design, source and asset attribution

This is an original course. The owner-provided design references were inspected in their deployed forms and, where available, their source repositories:

- Scientific Method Lab: reading-first course shell, search, prediction, experiment, interpretation, independent check, progress and deliberate offline saving.
- Digital Design: progressive exploration with visual models.
- Wellbeing Lab: voluntary participation and personal-observation privacy.
- Common Ground Biological Psychology and Neuroscience: approachable explanations and contextual examples.
- Labs catalogue: course discoverability and consistent links (authoritative source: `snowch/snowch.github.io`, `labs.md`).

No reference-site code, prose or artwork is reproduced. UI styling uses local system fonts, original vector diagrams and reusable CSS variables; there are no third-party runtime assets. Scientific references are individually documented in the evidence registry. The abstract model has calculated illustrative values, not redistributed data or claims about human concentrations.

See `src/site.css` for design tokens, colour themes, spacing and layout. Keep controls operable by keyboard, provide exact tables for plotted results and test at narrow and wide viewport widths.

## Deliberate offline access

A service worker manages only this course's base path. The build fingerprints all core files and emits a SHA-256 integrity manifest. Registration does not download lessons; the learner must select **Save offline copy**. A saved release is served from its verified cache until explicitly updated or removed. **Check for updates** retrieves the current manifest without replacing the saved release. Updates stage a complete new release, verify each file against the manifest, and switch the active release only after success. Reload the course to use the new release. Failure preserves the previous release; removal clears only this course's caches, not progress or other courses. Browser storage can be evicted, so recheck readiness before going offline.

Chapter 2 introduces an original deterministic feedback-loop model using two fictional scenarios, dimensionless level/reference indices and illustrative steps. The lab calculates all outputs locally, graphs and tabulates the same series, and provides a static calculated example when JavaScript is unavailable. No real measurements or study data are redistributed.

### Feedback explorer assumptions

Both fictional scenarios start at level and reference index zero. A shared one-time disturbance of +4 or −4 index units is applied at step 3; an optional common reference shift to +2 or −2 occurs at step 12. Steps 0–24 are illustrative, not real time. Scenario A has fixed gain 0.25 and zero additional delay; B has selectable gain 0 (off), 0.25 (weak), or 0.60 (strong) and zero, one or two additional delay steps.

For each new step, the model subtracts the gain times the stored difference between level and reference, then adds that step's disturbance. With no delay it uses the immediately preceding observation; with two additional steps of delay it uses the observation three steps before the new step. Before step zero the error is defined as zero. The reference is externally specified, not an emergent biological clock or adaptation mechanism. No other endocrine, neural, metabolic or physiological processes are modelled. See `src/feedback-model.mjs` and its tests for the precise recurrence and limits.

## Worked evidence and independent exploration

The core learning path is prerequisite explanation → prediction → directly rendered worked comparison → interpretation → independent check → takeaway. The same fixed examples are visible with or without JavaScript and are calculated using the existing pure models. [The shared course and lab quality guide](https://github.com/snowch/course-and-lab-shared/blob/main/docs/course-design-guide.md) is canonical for teaching and interaction design; new content must be reviewed against it. Only two optional explorers remain: saturation in lesson 1.3 and feedback in lesson 2.4, after prerequisites are introduced. Each asks the learner to choose and investigate a new question rather than reconstruct an authored case. Preserve complete numeric data and the bounded model, not unnecessary configuration steps.
