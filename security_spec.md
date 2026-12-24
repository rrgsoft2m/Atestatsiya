# Attestatsiya Casebook — Firestore Security Specification

## 1. Data Invariants
1. **Default Deny**: All unmatched document paths deny read and write (`allow read, write: if false;`).
2. **Admin Identity**: Admin status requires `request.auth != null && request.auth.token.email_verified == true` AND either matching the bootstrapped admin email (`rrgsoft2m@gmail.com`) or having a document at `/admins/{request.auth.uid}`. Never trust client-supplied role claims.
3. **Settings (`settings/public`)**: Only `settingId == 'public'` is readable publicly. Writes require verified `isAdmin()` and strict `isValidSetting(incoming())` validation with `request.time` on `updatedAt`.
4. **Questions (`questions/{questionId}`)**: Public/unauthenticated readers may only `get` or `list` questions where `disabled == false` (admins may read all). Creates, updates, and deletes require `isAdmin()`, valid ID regex, strict key allowlist, bounded option list (`2..6`), and server timestamp checks.
5. **Attempts (`attempts/{attemptId}`)**: Contains teacher name and school metadata (PII-adjacent). Blankets reads are strictly forbidden:
   - `get` / `list`: only `isAdmin()` OR the verified owner (`existing().ownerUid == request.auth.uid`).
   - `create`: verified signed-in user with `incoming().ownerUid == request.auth.uid`, valid bounded numeric score invariants (`percentage >= 0 && percentage <= 100`, `correctCount + wrongCount + unansweredCount == totalQuestions`), and `incoming().createdAt == request.time`.
   - `update` / `delete`: strictly `isAdmin()` with `isValidAttempt(incoming())` wrapping updates and immutable `ownerUid` / `createdAt`.
6. **Admins (`admins/{adminUid}`)**: Strictly `isAdmin()` for read and write. Users cannot self-assign admin roles.
7. **Secrets**: Telegram Bot token is NEVER stored in Firestore. It lives strictly on the Express server (`data/store.json` or `process.env.TELEGRAM_BOT_TOKEN`).

## 2. The "Dirty Dozen" Attack Payloads
1. **Shadow Field Injection on Attempt Create**: Add `{ isAdmin: true }` ghost field -> REJECTED by `hasOnly(...)`.
2. **Owner UID Spoofing**: Submit attempt with `ownerUid: "someone-else"` -> REJECTED by `incoming().ownerUid == request.auth.uid`.
3. **Unverified Admin Email Spoof**: Token has `email: "rrgsoft2m@gmail.com", email_verified: false` -> REJECTED by `request.auth.token.email_verified == true`.
4. **Self-Assigned Admin Record**: Normal user tries `setDoc(doc(db, 'admins', myUid), { email, role: 'admin' })` -> REJECTED by `isAdmin()`.
5. **PII Blanket List Scraping**: Non-admin executes `getDocs(collection(db, 'attempts'))` without `where('ownerUid', '==', myUid)` -> REJECTED by `allow list`.
6. **ID Poisoning**: Write document with 500-char or special-char ID `bad/../../id` -> REJECTED by `isValidId()`.
7. **Timestamp Forgery**: Create attempt with client-spoofed `createdAt: "2020-01-01"` -> REJECTED by `incoming().createdAt == request.time`.
8. **Score Tampering**: Create attempt with `percentage: 150` or `correctCount: 50, totalQuestions: 10` -> REJECTED by numeric invariant check.
9. **Denial-of-Wallet Large Question Payload**: Create question with 50KB prompt or 500 options -> REJECTED by `.size()` bounds.
10. **Disabled Question Leak**: Unauthenticated user tries `get` on a question with `disabled: true` -> REJECTED by `existing().disabled == false || isAdmin()`.
11. **Value Poisoning on Attempt Update**: Admin updates `percentage` to a string `"100%"` -> REJECTED by `isValidAttempt(incoming())`.
12. **Immutable Field Overwrite**: Admin update tries to alter `ownerUid` or `createdAt` -> REJECTED by immutability guard.
