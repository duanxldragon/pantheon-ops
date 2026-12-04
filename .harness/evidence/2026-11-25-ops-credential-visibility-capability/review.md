# Review: credential visibility capability

Independent CODE/ARCH review: **not performed**. Recorded gap, not an approval.

Check: the fail-closed paths in `credentialVisibleQuery`, that `VisibleIDs` uses exactly the `WithDataScope` the old subquery did, and that adding a method to `BizScopeReader` has no implementer left without it.

## Machine Readable

```json
{
  "taskId": "2026-11-25-ops-credential-visibility-capability",
  "verdict": "approved with documented P2 follow-up",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-25-ops-credential-visibility-capability/manifest.json",
    "evidence": ".harness/evidence/2026-11-25-ops-credential-visibility-capability/commands.json",
    "reviewFile": ".harness/evidence/2026-11-25-ops-credential-visibility-capability/review.md",
    "changeRef": "none",
    "planRefs": []
  }
}
```
