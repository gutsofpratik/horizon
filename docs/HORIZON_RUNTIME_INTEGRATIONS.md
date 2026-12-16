# Horizon v2.0.0 runtime integrations

Eligible desktop Code conversations use the bundled Rust harness and the Copilot SDK. The coding path scopes tools to one local repository, streams replies and tool events to the Horizon UI, and routes command approvals through Horizon. It supplies the current message, up to 200 characters, and [eight tool definitions](TOOL_CATALOG.md#code-harness).

The application also uses CopilotKit Runtime and an in-process AG-UI adapter for conversation paths that use the application tool registry. Horizon adapts the configured provider, applies tool and approval policies, and saves the result to the conversation.

The added file and visual tools are registered in the same Horizon catalog. Their schemas are available through `GET /api/tools` and through Horizon tool discovery. Registered tools remain subject to the active task, runtime availability, model capability, and approval mode.

[Browse the full application tool catalog](TOOL_CATALOG.md#application-tool-registry).

## Runtime requirements

- Windows packages include a native GenOffice pack and Open Computer Use helper. GenOffice uses workspace file identities and a private subprocess. Open Computer Use operates on the local Windows desktop with observed accessibility elements and window-relative coordinates. Both use Horizon's regular tool registry.
- The Windows launcher starts native services behind the Horizon shimmer. It downloads missing OfficeCLI, PDF, inference, and search dependencies and reuses verified installations. **Settings → Runtime** reports dependency and service errors.
- Windows starts its own authenticated SearXNG endpoint for general, news, and image search. A custom search endpoint or provider configured in Settings takes precedence. Automatic mode can fall back to DuckDuckGo for general searches.
- Windows x64 desktop setup downloads and verifies the pinned Obscura worker and its runtime DLLs. The web tools and Deep Research use it to read public HTML pages that need JavaScript. Agents can also request an explicit render with `web_fetch` and `render: true`. Each render uses a fresh worker, private process pipes, and Horizon's public-network rules.
- Isolated Python sessions, scripted tool batches, and plugins or skills that require an isolated worker have no native Windows implementation in this source release.
- The Horizon web browser and the worker browser use process-private Playwright connections. The worker blocks private addresses, including loopback, for network browsing. Use the existing local file preview path to review workspace HTML.
- New and revised artifacts use `artifact_save` by default. Existing draft tools are retained for legacy workflows. Web search keeps the configured Horizon providers and the task profile also offers document-focused search when eligible.

## Added tools

| Tool | Purpose |
| --- | --- |
| `document_genoffice_create` | Create DOCX or PDF with GenOffice from Markdown, restricted HTML, or title and blocks. A PDF can also be created from a registered source file. |
| `document_genoffice_formats` | List the file conversion routes supported by the installed GenOffice release. |
| `document_genoffice_info` | Identify a registered file and get format and document metadata from GenOffice. |
| `document_genoffice_extract` | Extract text from a registered DOCX, XLSX, XLSM, PPTX, PDF, Markdown, HTML, CSV or plain-text file. For a wider range or structured data, use the specific read tool. Convert legacy formats first. |
| `document_genoffice_read` | Read Word blocks and optional comments, revisions, headers, properties, notes, styles, fields, sections, or restricted HTML. Range uses zero-based block indexes. |
| `document_genoffice_edit` | Apply GenOffice Word operations to a new DOCX copy. Use document_guide for op schemas such as findReplace, tracked changes, tables, images, charts, comments, and sections. Reference uploaded assets with a file_id object in file fields. |
| `document_genoffice_check` | Check a DOCX for broken fields and references, missing assets, headings, and review issues. |
| `document_genoffice_compare` | Compare two DOCX files and save a redline with tracked changes. |
| `document_genoffice_convert` | Use GenOffice to convert Office, PDF, Markdown, HTML, CSV, ODF, Hancom, and legacy Office files along supported format routes. |
| `document_genoffice_merge` | Fill template placeholders in a DOCX, XLSX, or PPTX from JSON data and save an output copy. |
| `document_genoffice_render` | Render one page of a supported GenOffice document into a downloadable PNG. Page numbers are one-based. Use element to crop a PowerPoint element. |
| `document_genoffice_guide` | Get the GenOffice operation catalog index or an exact operation or group schema for Word, spreadsheets, and slides. Slide topics design and spec give the deck format. |
| `pdf_genoffice_read` | Read PDF text and page metadata with GenOffice. Page numbers are one-based. Scanned pages may have no text layer. |
| `pdf_genoffice_form_fields` | List the names and types of fields in an existing PDF form before filling it. |
| `pdf_genoffice_edit` | Edit a PDF copy using GenOffice. Fill form fields, set metadata, rotate, delete or reorder pages, append blank pages, or add text markup. Page indexes are zero-based. |
| `pdf_genoffice_pages` | Use GenOffice to extract, merge, split, insert, replace, crop or resize pages in a new PDF. Page indexes are zero-based. Crop sets the visible area and does not redact contents. |
| `spreadsheet_genoffice_create` | Create an editable XLSX with GenOffice from numbered, text, and formula cells or an uploaded CSV. |
| `spreadsheet_genoffice_inspect` | Read workbook values, formulas, and optional formatting from an XLSX or XLSM using GenOffice. Request a focused A1 range for large sheets. |
| `spreadsheet_genoffice_edit` | Create a revised workbook copy using GenOffice cell edits or workbook ops. The guide includes formulas, charts, tables, filters, pivot tables, and worksheet changes. |
| `spreadsheet_genoffice_check` | Check a workbook for formula, range, chart, and layout issues using GenOffice. |
| `spreadsheet_genoffice_links` | List external workbook links, or break selected numbered links into cached values in a new workbook copy. |
| `slides_genoffice_create` | Create an editable PPTX with GenOffice from title/body slides, slide operations, a deck spec, or a staged outline, style and page specs. |
| `slides_genoffice_read` | Read slide content, tables, notes, element IDs, layouts, and geometry from a PPTX. Slide indexes are zero-based. |
| `slides_genoffice_edit` | Apply any GenOffice slide operations to a new PPTX copy. Use slides_read for targets and document_guide for operations such as setText, layouts, charts, and transitions. |
| `slides_genoffice_delete` | Delete a zero-based slide from a new PPTX copy using GenOffice. |
| `slides_genoffice_replace` | Replace a zero-based slide in a new PPTX copy using a GenOffice page spec. |
| `slides_genoffice_check` | Validate a GenOffice deck outline or page spec, with optional style and outline context. |
| `slides_genoffice_audit` | Audit a PPTX for slide element overflow, overlap, and layout issues with GenOffice. |
| `computer_ocu_list_apps` | List the running apps on the connected desktop. |
| `computer_ocu_get_app_state` | Inspect a running app's window and accessibility tree before acting on it. |
| `computer_ocu_click` | Click an element index or window-relative screenshot coordinates from the latest Open Computer Use observation. |
| `computer_ocu_secondary_action` | Invoke an accessibility action listed for an observed element. |
| `computer_ocu_scroll` | Scroll an observed accessibility element. |
| `computer_ocu_drag` | Drag between coordinates relative to the observed app window. |
| `computer_ocu_type` | Enter text in the observed app using Open Computer Use. |
| `computer_ocu_key` | Send a key or chord such as Return or Ctrl+a to the observed app. |
| `computer_ocu_set_value` | Set the value of an observed editable accessibility element. |
