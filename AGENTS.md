<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Application architecture
- External recipients use external_agencies, never municipal account rows; external_dispatch_save stores immutable document/signature/recipient snapshots for PDF download with html2canvas-pro and jsPDF, without changing internal routing or claiming actual delivery.
- Registry circulation uses registry_refer_many for incoming official books and received memos; it creates authorized mailbox movements without copying documents or signatures, preserving recipient privacy and existing reply flows.
- Dashboard department creation reuses the shared unit dialogs, and sector completion reuses boxStats; presentation changes must not introduce a separate creation or progress calculation flow.
- Director margin entry uses a shared handwriting/typing editor; render typed Arabic to a wrapped PNG and save through the existing immutable margin insert so audit permissions and paper rendering stay unchanged.
- Director reminders reuse the signed memo save/send/reply flow with the visited unit preselected; this keeps recipient privacy, inbox notifications and replies under existing mailbox authorization.
- The dashboard's internal-memo action reuses MemoCompose and MemoWorkspace with a single recipient dropdown; signed delivery stays in the existing memo SQL flow.
- Administrative subunits use ERP department rows with payload.parent set to the registry mailbox sentinel; navigation nests them under administration without changing the registry workflow or introducing a foreign-key sentinel.
- Keep municipal sections in the authenticated dynamic section route and the home screen as a read-only sample; real records must never be fetched anonymously.
- Store municipal records in typed-kind ERP rows, movement timestamps separately, and signatures as immutable signer-owned rows; this keeps editable records separate from the audit history.
- Enforce director and sector-manager permissions in database policies, never in client metadata; UI permissions only mirror these restrictions.
- Use browser geolocation only after explicit opt-in while the page remains open, and save the latest location per signed-in user; a website does not provide background mobile tracking.
- Keep book alert rules director-owned and alert snapshots immutable except read state; a single SQL-only scheduled task plus rule-save and movement-close triggers creates idempotent alerts even while the UI is closed.
- Advance a book between registry, director and units only through the stage SQL functions, which check the caller's mailbox; `mail-rules.ts` mirrors them for the UI, so the cycle cannot be skipped from the browser.
- A unit account sees only books that passed through its mailbox (`can_see_book`); the registry and the director see all, which keeps mail private between departments.
- Create, reset and delete unit accounts only in `accounts.server.ts` after the database confirms the caller is the director or the head of the parent unit; heads manage only their own sections.
- Change store quantities only through the entry/withdrawal SQL function, which writes the movement and the balance together; this keeps the stocktake equal to the movement log.
- Draw vehicle pictures from the type table in `vehicles.tsx` for both the list and the map marker, so a new type is added in one place.
- A book referred to several units is held by every open `unit` movement, not by the payload `unit_id`; each unit writes its own reply and the book returns to the director only when the last one hands it back, so read holders through `boxesOfBook(book, movements)`.
- Early replies are a per-book flag set at referral: a returned answer opens a `director_sign` movement while the book stays in stage `unit`, so the director can read and sign early but the path closes only after the last unit returns.
- An internal letter or memo is a book in stage `memo_draft`/`memo`/`memo_done` owned by its `from_box`; it is saved, sent and filed only through the `memo_*` SQL functions, and each recipient holds it through its own open `memo*` movement, so a letter stays private to its sender and chosen recipients.
- A book attached to or answered by a letter becomes visible to whoever can see that letter (`can_see_book`), and `memo_save` only links books the writer can already see; this lets recipients read the attachment without widening mailbox access.
- Recipient pickers and the director's unit summary list only top-level departments and sectors; sections (`sector_id` = parent) render through `PickUnits` `subs`/`splitUnits` and stay collapsed until the parent is opened, because each unit refers onward to its own sections.
- Dashboard completion donuts read `completionShares` in `mail-rules.ts`: official books count as done when archived and memos when an answer was sent, kept as two separate shares so replies and letters never inflate book completion.
