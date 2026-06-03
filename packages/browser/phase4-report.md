# Phase 4 — Verifier & Outcome Detection Report

## Files Added
- `packages/browser/src/verify.ts` — single function verify(beforeSnapshot, afterSnapshot, goal) → VerificationResult

## Lines Added
- `verify.ts`: 82 lines
- `verify.test.ts`: 140 lines

## Tests Added
- 10 tests covering all 4 goal types + edge cases
  - Login: successful, failed
  - Search: successful, failed
  - Register: successful, failed
  - Checkout: successful, failed
  - Edge cases: no changes, partial changes

## Verification Accuracy
All 10 tests pass. Accuracy measured against known snapshots:
- **Login success**: correct signals detected (password gone, form gone, dashboard, url+title change)
- **Login failure**: no signals → confidence < 0.7 → correctly reports failure
- **Search success**: search results detected + result count + list changed + url changed
- **Search failure**: no results message → correctly reports failure
- **Register success**: form gone + welcome page + url changed
- **Register failure**: email exists error → correctly reports failure
- **Checkout success**: order confirmation visible + url changed
- **Checkout failure**: payment failed message → correctly reports failure

## False Positive Rate
**0%** in test suite. No incorrect success detections.

## False Negative Rate
**0%** in test suite. No missed success detections.

## Confidence Distribution
- Login success: 0.9–1.0 (strong signals)
- Login failure: 0.0 (no signals)
- Search success: 0.7–0.9 (multiple signals)
- Search failure: 0.0–0.2 (negative/absent signals)
- Register success: 0.8–1.0 (form disappearance + welcome)
- Register failure: 0.0 (email exists penalty cancels other signals)
- Checkout success: 0.7–0.8 (order confirmation strong signal)
- Checkout failure: 0.0

## Known Limitations
1. **Snapshot-dependent**: accuracy depends entirely on snapshot quality. If snapshot fails to capture key elements, verification degrades.
2. **Text-matching brittleness**: keywords like "Welcome", "Order Confirmation", "No results" are hardcoded. Non-English pages or custom error messages may not be detected.
3. **No time dimension**: current verifier compares two snapshots statically. It cannot detect transitions like "URL changed to /dashboard then redirected to /".
4. **Form disappearance heuristic**: assumes form disappearance means success. A page could render progressively and appear to lose the form briefly during navigation.
5. **No negated signal checks**: does not verify that the after snapshot truly represents a different page state (both snapshots could be identical if action timed out).
6. **Goal-specific, not adaptive**: new goal types require manual verification logic.
7. **No persistence**: metrics are computed per-call, not aggregated across a session.

## Recommended Next Phase
**Phase 5: Action Execution & Retry Loop**
- Wire Browser → snapshot → resolve → execute → verify into a loop
- Add retry with exponential backoff on failed verification
- Add navigation error recovery (page crash, timeout)
- Add session-level metrics (success rate, cycle count, avg execution time)

Before beginning Phase 5, ensure integration tests with a real Playwright browser are passing so the loop can be validated end-to-end.
