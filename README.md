# Human Biochemistry Lab

**How your chemistry influences you, and how you influence it.**

An original, free browser course on chemical signalling, behaviour and evidence-led reasoning for adults with no science prerequisites. No accounts, devices, coding, or bodily-fluid samples are needed.

## Current coverage

The entire 15-chapter, 60-lesson curriculum from [issue #1](https://github.com/snowch/human-biochemistry-lab/issues/1) is scaffolded. Chapters 1–2, **Chemical communication** and **Biological regulation**, have eight available lessons; the other 13 chapters and 52 lesson routes are clearly labelled planned and contain no lesson material. Only available lessons count toward reading progress. This is an educational draft, not medical advice. An independent Codex agent performs AI-assisted scientific editorial review; the course has not received qualified human scientific or medical approval.

## Development

Requires Node.js 22+ and npm. The site uses built-in browser APIs, with no third-party runtime dependencies.

```sh
npm ci
npm run build
npm test
npx playwright install chromium
npm run test:e2e
npm run preview
```

Open http://localhost:3000/human-biochemistry-lab/. For all checks use `npm run check`. Set `CHROMIUM_PATH` to use an installed compatible Chromium for E2E tests. Generated files in `dist/` are not committed; GitHub Actions builds and deploys the artifact to GitHub Pages using the project subpath.

## Contributing

Review new and revised content against the [shared course and lab quality guide](https://github.com/snowch/course-and-lab-shared/blob/main/docs/course-design-guide.md) before publishing; keep course-specific verification and preservation maps in [docs/course-audit](docs/course-audit/). See [content and evidence schema](docs/content.md), [design and attribution](docs/design.md), and [editorial review](docs/editorial.md). Prefer a complete, small chapter or component PR. Keep stable IDs, run all checks, review the original sources at claim level, and record outstanding editorial limitations. Both independent Codex scientific editorial review and separate technical review are required before merging scientific content. CI validates complete, current editorial records. Do not claim qualified human or clinical approval.

## Privacy and limitations

Reading progress may be kept on this browser. Non-personal predictions, checked answers, and fictional explorer settings are kept only in the current tab session; optional private notes remain transient and are never exported. No telemetry, accounts, external tracking, health measurements or individual predictions are used in this slice. The receptor and feedback models are explicitly abstract; their values have no clinical meaning. External reading requires internet access. The optional offline download is confined to this application.
