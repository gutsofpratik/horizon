use crate::{api::Workspace, store::Store};
use anyhow::{Context, Result, bail, ensure};
use ignore::WalkBuilder;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use similar::TextDiff;
use std::{
    collections::{BTreeMap, BTreeSet, VecDeque},
    fs::{self, File},
    io::{self, Read, Write},
    ops::Range,
    path::{Component, Path, PathBuf},
};
use tokio_util::sync::CancellationToken;
use tree_sitter::{Language, Node, Parser};

pub const FILE_LIMIT: usize = 192 * 1024;

pub fn open_root(path: &Path) -> Result<PathBuf> {
    let root = path.canonicalize().context("cannot locate workspace")?;
    ensure!(root.is_dir(), "workspace must be a directory");
    Ok(root)
}

pub fn resolve(root: &Path, relative: &Path, allow_missing: bool) -> Result<PathBuf> {
    ensure!(
        root.canonicalize()? == root,
        "workspace root changed; reopen it"
    );
    if relative == Path::new(".") {
        return Ok(root.to_owned());
    }
    ensure!(
        !relative.as_os_str().is_empty() && !relative.is_absolute(),
        "expected a workspace-relative path"
    );
    let mut path = root.to_owned();
    let mut parts = relative.components().peekable();
    while let Some(component) = parts.next() {
        let Component::Normal(name) = component else {
            bail!("invalid workspace path");
        };
        let name = name.to_str().context("path must be Unicode")?;
        let stem = name
            .split('.')
            .next()
            .unwrap_or_default()
            .to_ascii_uppercase();
        ensure!(
            !name.contains([':', '\\', '/', '\0'])
                && !name.ends_with([' ', '\t', '.'])
                && !name.eq_ignore_ascii_case(".git")
                && !name.eq_ignore_ascii_case(".env")
                && !name.to_ascii_lowercase().starts_with(".env.")
                && !matches!(
                    stem.as_str(),
                    "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
                )
                && !(stem.len() == 4
                    && (stem.starts_with("COM") || stem.starts_with("LPT"))
                    && stem.as_bytes()[3].is_ascii_digit()),
            "policy rejected workspace path"
        );
        path.push(name);
        match fs::symlink_metadata(&path) {
            Ok(metadata) => ensure!(
                !is_link(&metadata),
                "symbolic links and reparse points are outside the file tool contract"
            ),
            Err(error)
                if error.kind() == io::ErrorKind::NotFound
                    && allow_missing
                    && parts.peek().is_none() =>
            {
                return Ok(path);
            }
            Err(error) => return Err(error.into()),
        }
    }
    ensure!(
        path.canonicalize()?.starts_with(root),
        "path escapes the workspace"
    );
    Ok(path)
}

fn is_link(metadata: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        metadata.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    metadata.file_type().is_symlink()
}

pub fn relative(root: &Path, path: &Path) -> Result<String> {
    let path = path.strip_prefix(root)?;
    Ok(path
        .to_str()
        .context("path must be Unicode")?
        .replace('\\', "/"))
}

pub fn read(root: &Path, path: &str) -> Result<String> {
    let full = resolve(root, Path::new(path), false)?;
    read_file(&full)
}

fn read_file(full: &Path) -> Result<String> {
    let file = File::open(full)?;
    let metadata = file.metadata()?;
    ensure!(
        metadata.is_file() && !is_link(&metadata),
        "expected a regular workspace file"
    );
    ensure!(
        metadata.len() <= FILE_LIMIT as u64,
        "file exceeds {FILE_LIMIT} bytes"
    );
    let mut bytes = Vec::new();
    file.take((FILE_LIMIT + 1) as u64).read_to_end(&mut bytes)?;
    ensure!(
        bytes.len() <= FILE_LIMIT && !bytes.contains(&0),
        "expected a bounded UTF-8 source file"
    );
    String::from_utf8(bytes).context("expected UTF-8 source text")
}

pub(crate) fn read_optional(root: &Path, path: &str) -> Result<Option<String>> {
    let full = resolve(root, Path::new(path), true)?;
    match read_file(&full) {
        Ok(text) => Ok(Some(text)),
        Err(error)
            if error
                .downcast_ref::<io::Error>()
                .is_some_and(|e| e.kind() == io::ErrorKind::NotFound) =>
        {
            Ok(None)
        }
        Err(error) => Err(error),
    }
}

pub fn hash(text: &str) -> String {
    format!("{:x}", Sha256::digest(text.as_bytes()))
}

pub fn truncate(text: &str, max: usize) -> &str {
    let index = text.floor_char_boundary(max.min(text.len()));
    &text[..index]
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Patch {
    pub path: String,
    #[schemars(description = "Rust, JavaScript and TypeScript only. For other files omit this field and patch exact text.")]
    pub symbol: Option<String>,
    pub expected_hash: Option<String>,
    pub old: Option<String>,
    pub new: String,
    #[serde(default = "validate_by_default")]
    pub validate: bool,
}

fn validate_by_default() -> bool {
    true
}

#[derive(Debug, Serialize)]
pub struct PatchResult {
    pub path: String,
    pub hash: String,
    pub symbol: Option<String>,
    pub diagnostics: Vec<String>,
}

pub fn patch(
    store: &Store,
    workspace: &Workspace,
    run_id: &str,
    patch: &Patch,
) -> Result<PatchResult> {
    let new = &patch.new;
    ensure!(
        new.len() <= FILE_LIMIT && !new.contains('\0'),
        "invalid patch replacement"
    );
    let full = resolve(&workspace.root, Path::new(&patch.path), true)?;
    let path = relative(&workspace.root, &full)?;
    let before = read_optional(&workspace.root, &path)?;
    let after = match (
        &before,
        patch.expected_hash.as_deref(),
        patch.old.as_deref(),
    ) {
        (None, None, None) if patch.symbol.is_none() => new.to_owned(),
        (Some(before), Some(expected), Some(old)) => {
            ensure!(
                hash(before) == expected,
                "stale patch: file hash changed; read the file again"
            );
            let range = match &patch.symbol {
                Some(symbol) => symbol_range(&path, before, symbol)?,
                None => 0..before.len(),
            };
            replace_range(before, range, old, new)?
        }
        _ => bail!("patch requires an absent file or a matching hash and old text"),
    };
    save_edit(
        store,
        workspace,
        run_id,
        EditContent {
            path,
            full,
            before,
            after,
            symbol: patch.symbol.clone(),
            validate: patch.validate,
        },
    )
}

struct EditContent {
    path: String,
    full: PathBuf,
    before: Option<String>,
    after: String,
    symbol: Option<String>,
    validate: bool,
}

pub(crate) fn write(
    store: &Store,
    workspace: &Workspace,
    run_id: &str,
    args: &crate::tools::Write,
) -> Result<PatchResult> {
    let full = resolve(&workspace.root, Path::new(&args.path), true)?;
    let path = relative(&workspace.root, &full)?;
    let before = read_optional(&workspace.root, &path)?;
    match (before.as_deref(), args.expected_hash.as_deref()) {
        (None, None) => (),
        (Some(text), Some(expected)) if hash(text) == expected => (),
        _ => bail!("write requires an absent file or the current full-file SHA-256"),
    }
    save_edit(
        store,
        workspace,
        run_id,
        EditContent {
            path,
            full,
            before,
            after: args.content.clone(),
            symbol: None,
            validate: args.validate.unwrap_or(true),
        },
    )
}

pub(crate) fn replace_ast(
    store: &Store,
    workspace: &Workspace,
    run_id: &str,
    args: &crate::tools::Ast,
) -> Result<PatchResult> {
    let text = read(&workspace.root, &args.path)?;
    let range = symbol_range(&args.path, &text, &args.symbol)?;
    patch(
        store,
        workspace,
        run_id,
        &Patch {
            path: args.path.clone(),
            symbol: Some(args.symbol.clone()),
            expected_hash: Some(args.expected_hash.clone()),
            old: Some(text[range].to_owned()),
            new: args.replacement.clone(),
            validate: true,
        },
    )
}

fn save_edit(
    store: &Store,
    workspace: &Workspace,
    run_id: &str,
    edit: EditContent,
) -> Result<PatchResult> {
    let EditContent {
        path,
        full,
        before,
        after,
        symbol,
        validate,
    } = edit;
    ensure!(
        before.as_ref() != Some(&after) && after.len() <= FILE_LIMIT && !after.contains('\0'),
        "edit is empty or exceeds the UTF-8 file contract"
    );
    let diagnostics = if validate {
        syntax(&path, &after).diagnostics
    } else {
        Vec::new()
    };
    let existing_errors = if diagnostics.is_empty() {
        0
    } else {
        before
            .as_ref()
            .map_or(0, |source| syntax(&path, source).diagnostics.len())
    };
    ensure!(
        diagnostics.len() <= existing_errors,
        "patch introduces a syntax error: {}",
        diagnostics.join("; ")
    );
    let parent = full.parent().context("cannot edit the workspace root")?;
    let mut temp = tempfile::NamedTempFile::new_in(parent)?;
    if before.is_some() {
        temp.as_file()
            .set_permissions(fs::metadata(&full)?.permissions())?;
    }
    temp.write_all(after.as_bytes())?;
    temp.as_file().sync_all()?;

    // A pending record lets restart distinguish a committed replacement from a concurrent user edit.
    let edit_id = store.stage_edit(run_id, &path, before.as_deref(), &after)?;
    let write_result = (|| -> Result<()> {
        ensure!(
            read_optional(&workspace.root, &path)? == before,
            "stale patch: file changed during the edit"
        );
        if before.is_none() {
            temp.persist_noclobber(&full)?;
        } else {
            temp.persist(&full)?;
        }
        Ok(())
    })();
    if let Err(error) = write_result {
        store.settle_edit(edit_id, "aborted")?;
        return Err(error);
    }
    store.settle_edit(edit_id, "applied")?;
    Ok(PatchResult {
        path: path.clone(),
        hash: hash(&after),
        symbol,
        diagnostics,
    })
}

fn replace_range(before: &str, range: Range<usize>, old: &str, new: &str) -> Result<String> {
    use std::borrow::Cow;
    let crlf = before.contains("\r\n") && !before.replace("\r\n", "").contains(['\r', '\n']);
    let lf = before.contains('\n') && !before.contains('\r');
    let normalize = |text: &str| {
        let text = text.replace("\r\n", "\n");
        if crlf {
            text.replace('\n', "\r\n")
        } else {
            text
        }
    };
    let (old, new) = if crlf || lf {
        (Cow::Owned(normalize(old)), Cow::Owned(normalize(new)))
    } else {
        (Cow::Borrowed(old), Cow::Borrowed(new))
    };
    let first = old
        .chars()
        .next()
        .context("patch needs a nonempty old range")?;
    let scope = &before[range.clone()];
    let offset = scope
        .find(old.as_ref())
        .context("patch old text was not found in the selected scope")?;
    ensure!(
        !scope[offset + first.len_utf8()..].contains(old.as_ref()),
        "patch matches multiple ranges in the selected scope"
    );
    let start = range.start + offset;
    let mut after = before.to_owned();
    after.replace_range(start..start + old.len(), &new);
    Ok(after)
}

#[cfg(test)]
#[test]
fn patch_matching_preserves_line_endings_and_rejects_ambiguous_matches() {
    let replace =
        |before: &str, old: &str, new: &str| replace_range(before, 0..before.len(), old, new);
    assert_eq!(
        replace("one\r\ntwo\r\nthree\r\n", "one\ntwo", "first\nsecond").unwrap(),
        "first\r\nsecond\r\nthree\r\n"
    );
    assert_eq!(
        replace("one\ntwo\n", "one\r\ntwo", "first\r\nsecond").unwrap(),
        "first\nsecond\n"
    );
    assert!(replace("aaa", "aa", "one").is_err());
    assert!(replace("one\r\ntwo\n", "one\ntwo", "first").is_err());
}

pub fn recover_edits(store: &Store) -> Result<()> {
    for edit in store.reverting_edits()? {
        let status = match read_optional(&edit.root, &edit.path) {
            Ok(current) if current == edit.before => "rolled_back",
            Ok(current) if current.as_deref() == Some(&edit.after) => "applied",
            _ => "conflict",
        };
        store.change_edit_status(edit.id, "reverting", status)?;
    }
    for edit in store.pending_edits()? {
        let status = match read_optional(&edit.root, &edit.path) {
            Ok(current) if current.as_deref() == Some(edit.after.as_str()) => "applied",
            Ok(current) if current == edit.before => "aborted",
            _ => "conflict",
        };
        store.settle_edit(edit.id, status)?;
        store.event(
            &edit.run_id,
            "edit.reconciled",
            serde_json::json!({"path":edit.path,"status":status}),
        )?;
    }
    Ok(())
}

pub fn diff(store: &Store, run_id: &str) -> Result<(Vec<String>, String, bool)> {
    let mut changes = BTreeMap::new();
    for edit in store.applied_edits(run_id)? {
        changes
            .entry(edit.path)
            .and_modify(|pair: &mut (Option<String>, String)| pair.1 = edit.after.clone())
            .or_insert((edit.before, edit.after));
    }
    let mut paths = Vec::new();
    let mut output = String::new();
    let mut truncated = false;
    for (path, (before, after)) in changes {
        if before.as_ref() == Some(&after) {
            continue;
        }
        paths.push(path.clone());
        let old = if before.is_none() {
            "/dev/null".into()
        } else {
            format!("a/{path}")
        };
        if output.len() < 256 * 1024 {
            output.push_str(
                &TextDiff::from_lines(before.as_deref().unwrap_or(""), &after)
                    .unified_diff()
                    .header(&old, &format!("b/{path}"))
                    .to_string(),
            );
        } else {
            truncated = true;
        }
    }
    truncated |= output.len() > 256 * 1024;
    output.truncate(output.floor_char_boundary(output.len().min(256 * 1024)));
    Ok((paths, output, truncated))
}

#[derive(Clone, Debug, Serialize)]
pub struct Match {
    pub path: String,
    pub line: u32,
    pub text: String,
}

pub(crate) fn files(root: &Path) -> impl Iterator<Item = PathBuf> {
    WalkBuilder::new(root)
        .follow_links(false)
        .require_git(false)
        .git_global(false)
        .filter_entry(|entry| {
            !matches!(
                entry.file_name().to_str(),
                Some(".git" | "node_modules" | "target" | "dist" | ".venv" | ".local")
            )
        })
        .build()
        .filter_map(Result::ok)
        .take(16000)
        .filter_map(|entry| {
            (entry.file_type()?.is_file() && entry.metadata().ok()?.len() <= FILE_LIMIT as u64)
                .then(|| entry.into_path())
        })
}

pub(crate) fn search(
    root: &Path,
    args: &crate::tools::Search,
    limit: usize,
    cancel: &CancellationToken,
) -> Result<Vec<Match>> {
    use crate::tools::SearchScope;
    let query = &args.query;
    let scope = args.scope.unwrap_or(SearchScope::Both);
    ensure!(
        !query.trim().is_empty() && query.len() <= 256,
        "invalid search query"
    );
    let pattern = if args.regex {
        query.to_owned()
    } else {
        regex::escape(query)
    };
    let matcher = regex::RegexBuilder::new(&pattern)
        .case_insensitive(true)
        .size_limit(1024 * 1024)
        .build()
        .context("invalid search expression")?;
    let mut hits = Vec::new();
    let mut scanned = 0;
    for full in files(root) {
        if cancel.is_cancelled() || hits.len() >= limit || scanned >= 16 * 1024 * 1024 {
            break;
        }
        let path = relative(root, &full)?;
        if scope != SearchScope::Content && matcher.is_match(&path) {
            hits.push(Match {
                path: path.clone(),
                line: 0,
                text: String::new(),
            });
            if hits.len() >= limit {
                break;
            }
        }
        if scope == SearchScope::Paths {
            continue;
        }
        let Ok(text) = read(root, &path) else {
            continue;
        };
        scanned += text.len();
        for (index, line) in text.lines().enumerate() {
            if matcher.is_match(line) {
                hits.push(Match {
                    path: path.clone(),
                    line: index as u32 + 1,
                    text: truncate(line, 400).into(),
                });
                if hits.len() >= limit {
                    break;
                }
            }
        }
    }
    Ok(hits)
}

#[derive(Clone, Debug, Serialize, Default)]
pub struct Facts {
    pub symbols: Vec<Symbol>,
    pub imports: Vec<String>,
    pub diagnostics: Vec<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Symbol {
    pub name: String,
    pub kind: String,
    pub line: usize,
}

pub fn language_id(path: &str) -> Option<&'static str> {
    match Path::new(path).extension()?.to_str()? {
        "rs" => Some("rust"),
        "js" | "mjs" | "cjs" => Some("javascript"),
        "jsx" => Some("javascriptreact"),
        "ts" | "mts" | "cts" => Some("typescript"),
        "tsx" => Some("typescriptreact"),
        _ => None,
    }
}

fn grammar(path: &str) -> Option<Language> {
    match language_id(path)? {
        "rust" => Some(tree_sitter_rust::LANGUAGE.into()),
        "javascript" | "javascriptreact" => Some(tree_sitter_javascript::LANGUAGE.into()),
        "typescript" => Some(tree_sitter_typescript::LANGUAGE_TYPESCRIPT.into()),
        "typescriptreact" => Some(tree_sitter_typescript::LANGUAGE_TSX.into()),
        _ => None,
    }
}

pub fn syntax(path: &str, text: &str) -> Facts {
    syntax_with_focus(path, text, &[]).0
}

fn syntax_with_focus(path: &str, text: &str, words: &[String]) -> (Facts, Option<usize>) {
    let mut facts = Facts::default();
    let mut focus = None;
    let Some(language) = grammar(path) else {
        return (facts, focus);
    };
    let mut parser = Parser::new();
    if parser.set_language(&language).is_err() {
        return (facts, focus);
    }
    if let Some(tree) = parser.parse(text, None) {
        let mut stack = vec![tree.root_node()];
        while let Some(node) = stack.pop() {
            if focus.is_none()
                && !words.is_empty()
                && let Some(name) = symbol_name(node)
                && words
                    .iter()
                    .any(|word| word.eq_ignore_ascii_case(&text[name.byte_range()]))
            {
                focus = Some(node.start_position().row);
            }
            add_fact(node, text, &mut facts);
            let mut cursor = node.walk();
            let children: Vec<_> = node.named_children(&mut cursor).collect();
            stack.extend(children.into_iter().rev());
        }
    }
    (facts, focus)
}

pub(crate) fn symbol_range(path: &str, text: &str, symbol: &str) -> Result<Range<usize>> {
    ensure!(
        !symbol.is_empty() && symbol.len() <= 256,
        "invalid symbol name"
    );
    let grammar = grammar(path).context("Symbol lookup supports Rust, JavaScript, and TypeScript only. For other files omit symbol, read a line range, then patch exact text with the full-file hash.")?;
    let mut parser = Parser::new();
    parser.set_language(&grammar)?;
    let tree = parser
        .parse(text, None)
        .context("symbol lookup could not parse the file")?;
    let mut found = None;
    let mut stack = vec![tree.root_node()];
    while let Some(node) = stack.pop() {
        if symbol_name(node).is_some_and(|name| &text[name.byte_range()] == symbol) {
            ensure!(found.is_none(), "symbol {symbol} is ambiguous in {path}");
            let mut declaration = node;
            if node.kind() == "variable_declarator"
                && let Some(parent) = node.parent()
                && matches!(
                    parent.kind(),
                    "lexical_declaration" | "variable_declaration"
                )
                && parent.named_child_count() == 1
            {
                declaration = parent;
            }
            if let Some(parent) = declaration.parent()
                && parent.kind() == "export_statement"
                && parent.child_by_field_name("declaration") == Some(declaration)
            {
                declaration = parent;
            }
            found = Some(declaration.byte_range());
        }
        let mut cursor = node.walk();
        stack.extend(node.named_children(&mut cursor));
    }
    found.with_context(|| format!("symbol {symbol} was not found in {path}"))
}

fn symbol_name(node: Node<'_>) -> Option<Node<'_>> {
    match node.kind() {
        "function_item"
        | "struct_item"
        | "enum_item"
        | "trait_item"
        | "const_item"
        | "static_item"
        | "type_item"
        | "function_declaration"
        | "generator_function_declaration"
        | "class_declaration"
        | "method_definition"
        | "variable_declarator"
        | "type_alias_declaration"
        | "interface_declaration"
        | "enum_declaration" => node.child_by_field_name("name"),
        _ => None,
    }
}

fn add_fact(node: Node<'_>, text: &str, facts: &mut Facts) {
    let line = node.start_position().row + 1;
    if (node.is_error() || node.is_missing()) && facts.diagnostics.len() < 12 {
        facts.diagnostics.push(format!(
            "line {line}: {}",
            if node.is_missing() {
                "missing syntax"
            } else {
                "syntax error"
            }
        ));
    }
    if matches!(
        node.kind(),
        "import_statement" | "use_declaration" | "mod_item"
    ) && facts.imports.len() < 24
    {
        let value = &text[node.byte_range()];
        facts.imports.push(truncate(value, 220).into());
    }
    if facts.symbols.len() < 64
        && let Some(name) = symbol_name(node)
    {
        facts.symbols.push(Symbol {
            name: truncate(&text[name.byte_range()], 128).into(),
            kind: node.kind().into(),
            line,
        });
    }
}

pub fn terms(prompt: &str) -> Vec<String> {
    let mut words = Vec::new();
    for word in prompt.split(|c: char| !(c.is_alphanumeric() || "_.-/".contains(c))) {
        let word = word.trim_matches(['.', '/', '-']).to_lowercase();
        if word.len() > 2
            && word.len() < 100
            && ![
                "the", "this", "and", "from", "with", "into", "make", "please", "file", "code",
                "change", "update", "should",
            ]
            .contains(&word.as_str())
            && !words.contains(&word)
        {
            words.push(word);
        }
    }
    words.truncate(16);
    words
}

pub(crate) fn mentioned_paths(prompt: &str) -> Vec<String> {
    fn candidate(text: &str) -> Option<String> {
        let path = text.trim().replace('\\', "/");
        let path = path.trim_start_matches("./");
        (!path.is_empty()
            && path.len() <= 512
            && !path.contains(['\r', '\n'])
            && (path.contains('/') || Path::new(path).extension().is_some()))
        .then(|| path.to_owned())
    }

    fn gather(text: &str, paths: &mut BTreeSet<String>) {
        paths.extend(
            text.split(|c: char| !(c.is_alphanumeric() || "_.-/\\".contains(c)))
                .filter_map(|word| candidate(word.trim_end_matches('.'))),
        );
    }

    let mut paths = BTreeSet::new();
    let mut rest = prompt;
    while let Some(index) = rest.find(['\u{0060}', '"']) {
        gather(&rest[..index], &mut paths);
        let quote = rest.as_bytes()[index] as char;
        rest = &rest[index + 1..];
        let Some(end) = rest.find(quote) else { break };
        if let Some(path) = candidate(&rest[..end]) {
            paths.insert(path);
        } else {
            gather(&rest[..end], &mut paths);
        }
        rest = &rest[end + 1..];
    }
    gather(rest, &mut paths);
    paths.into_iter().take(64).collect()
}

#[cfg(test)]
#[test]
fn context_prioritizes_named_files_after_generic_prompt_terms() -> Result<()> {
    let workspace = tempfile::tempdir()?;
    let root = open_root(workspace.path())?;
    fs::create_dir(root.join("src"))?;
    fs::write(root.join("src/price.py"), "def price():\n    return 1\n")?;
    fs::write(root.join("price.py"), "unrelated example")?;
    let prompt = "Inspect current behavior carefully before completing each requested edit through ordinary project tooling. Preserve external callers, established formatting, precise output, existing interfaces, and all unrelated behavior. Then fix src\\price.py.";
    let evidence = context(
        &root,
        &terms(prompt),
        &mentioned_paths(prompt),
        12_000,
        &CancellationToken::new(),
    )?;
    assert!(
        evidence
            .text
            .starts_with("\nsrc/price.py (full file, sha256 ")
    );
    assert!(evidence.text.contains("def price():"));
    assert_eq!(
        evidence.hashes["src/price.py"].hash,
        hash("def price():\n    return 1\n")
    );
    Ok(())
}

#[derive(Default)]
pub(crate) struct RetrievedContext {
    pub text: String,
    pub hashes: BTreeMap<String, ObservedSource>,
}

#[derive(Clone)]
pub(crate) struct ObservedSource {
    pub hash: String,
    pub complete: bool,
}

pub(crate) fn context(
    root: &Path,
    words: &[String],
    mentioned_paths: &[String],
    budget: usize,
    cancel: &CancellationToken,
) -> Result<RetrievedContext> {
    if words.is_empty() && mentioned_paths.is_empty() {
        return Ok(RetrievedContext::default());
    }
    let mut matches = Vec::new();
    let explicit = mentioned_paths
        .iter()
        .filter(|path| {
            !path.split('/').any(|part| {
                part.starts_with('.') || matches!(part, "node_modules" | "target" | "dist")
            }) && resolve(root, Path::new(path), false)
                .is_ok_and(|file| file.is_file())
        })
        .cloned()
        .collect::<BTreeSet<_>>();
    let mentioned_lower = mentioned_paths
        .iter()
        .map(|path| path.to_lowercase())
        .collect::<Vec<_>>();
    let mut read_budget = 2usize * 1024 * 1024;
    let scan_limit = if !explicit.is_empty() && explicit.len() == mentioned_paths.len() {
        0
    } else {
        6000
    };
    for full in files(root).take(scan_limit) {
        if cancel.is_cancelled() {
            break;
        }
        let path = relative(root, &full)?;
        let lower = path.to_lowercase();
        if explicit.contains(&path) {
            continue;
        }
        let exact_mention = mentioned_lower.iter().any(|mentioned| {
            lower == *mentioned
                || lower
                    .strip_suffix(mentioned.as_str())
                    .is_some_and(|prefix| prefix.ends_with('/'))
        });
        let path_score = usize::from(exact_mention) * 100
            + words
                .iter()
                .filter(|word| lower.contains(word.as_str()))
                .count()
                * 4;
        let mut symbol_score = 0;
        if path_score == 0
            && read_budget > 0
            && language_id(&path).is_some()
            && let Ok(text) = read(root, &path)
        {
            read_budget = read_budget.saturating_sub(text.len());
            let searchable = text.to_ascii_lowercase();
            if words.iter().any(|word| searchable.contains(word)) {
                let facts = syntax(&path, &text);
                symbol_score = facts
                    .symbols
                    .iter()
                    .filter(|symbol| {
                        words
                            .iter()
                            .any(|word| symbol.name.to_ascii_lowercase().contains(word))
                    })
                    .count()
                    .min(3);
            }
        }
        let score = path_score + symbol_score;
        if score > 0 {
            matches.push((std::cmp::Reverse(score), path));
        }
    }
    matches.sort();
    let seeds = explicit.into_iter().chain(matches.into_iter().map(|(_, path)| path))
        .take(5)
        .collect::<Vec<_>>();
    let mut result = RetrievedContext::default();
    let mut included = std::collections::BTreeSet::new();
    for path in &seeds {
        if cancel.is_cancelled() || result.text.len() >= budget {
            break;
        }
        let Ok(text) = read(root, path) else {
            continue;
        };
        let complete = text.len() <= 2500;
        let (facts, focus) = syntax_with_focus(path, &text, if complete { &[] } else { words });
        included.insert(path.clone());
        let coverage = if complete { "full file" } else { "preview" };
        let digest = hash(&text);
        let excerpt = if complete {
            text.clone()
        } else {
            let lines = text.lines().collect::<Vec<_>>();
            let location = focus.or_else(|| {
                lines.iter().position(|line| {
                    let trimmed = line.trim_start();
                    let Some(declaration) = trimmed
                        .strip_prefix("def ")
                        .or_else(|| trimmed.strip_prefix("async def "))
                    else {
                        return false;
                    };
                    let name = declaration.split('(').next().unwrap_or_default();
                    words.iter().any(|word| word.eq_ignore_ascii_case(name))
                })
            });
            match location {
                Some(line) => {
                    let start = line.saturating_sub(2);
                    let body = lines[start..(line + 20).min(lines.len())].join("\n");
                    format!("Lines {} onward:\n{}", start + 1, truncate(&body, 2380))
                }
                None => truncate(&text, 2500).to_owned(),
            }
        };
        result.text.push_str(&format!(
            "\n{path} ({coverage}, sha256 {digest})\n{}\n",
            excerpt
        ));
        if result.text.len() <= budget {
            result.hashes.insert(
                path.clone(),
                ObservedSource {
                    hash: digest,
                    complete,
                },
            );
        }
        let relevant_symbols = facts
            .symbols
            .iter()
            .filter(|symbol| {
                words
                    .iter()
                    .any(|word| symbol.name.to_ascii_lowercase().contains(word))
            })
            .take(8)
            .map(|symbol| format!("{}:{}", symbol.name, symbol.line))
            .collect::<Vec<_>>();
        if !relevant_symbols.is_empty() {
            result.text.push_str(&format!(
                "Relevant symbols: {}\n",
                relevant_symbols.join(", ")
            ));
        }
        for import in facts.imports.iter().take(8) {
            if let Some((dependency, source)) = related_sources(path, import)
                .into_iter()
                .filter_map(|candidate| {
                    let name = candidate.to_str()?.replace('\\', "/");
                    if included.contains(&name) || seeds.contains(&name) {
                        return None;
                    }
                    read(root, &name).ok().map(|source| (name, source))
                })
                .next()
            {
                result.text.push_str(&format!(
                    "\nDependency {path} -> {dependency}\n{}\n",
                    truncate(&source, 950)
                ));
                included.insert(dependency);
            }
            if result.text.len() >= budget {
                break;
            }
        }
    }
    result.text.truncate(
        result
            .text
            .floor_char_boundary(result.text.len().min(budget)),
    );
    Ok(result)
}

#[cfg(test)]
#[test]
fn context_finds_a_named_function_beyond_the_file_preview() -> Result<()> {
    let workspace = tempfile::tempdir()?;
    let root = open_root(workspace.path())?;
    let prefix = "def other():\n    return 'keep'\n\n".repeat(150);
    fs::write(root.join("Ranking.py"), format!("{prefix}def select(values):\n    return values\n"))?;
    let prompt = "Fix Ranking.py select()";
    let evidence = context(&root, &terms(prompt), &mentioned_paths(prompt), 12_000, &CancellationToken::new())?;
    assert!(evidence.text.contains("def select(values):"));
    assert!(!evidence.text.contains(&prefix));
    assert!(!evidence.hashes["Ranking.py"].complete);
    Ok(())
}

pub(crate) fn related_sources(path: &str, import: &str) -> Vec<PathBuf> {
    let parent = Path::new(path).parent().unwrap_or_else(|| Path::new(""));
    let import = import.trim();
    if language_id(path) == Some("rust") {
        let base = if let Some(name) = import
            .strip_prefix("mod ")
            .and_then(|value| value.strip_suffix(';'))
        {
            parent.join(name.trim())
        } else if let Some(name) = import
            .strip_prefix("use crate::")
            .and_then(|value| value.split("::").next())
        {
            let src = Path::new(path)
                .ancestors()
                .find(|ancestor| ancestor.file_name().is_some_and(|name| name == "src"));
            src.unwrap_or(parent).join(name)
        } else {
            return vec![];
        };
        return vec![base.with_extension("rs"), base.join("mod.rs")];
    }
    let Some(dependency) = import
        .split(['\'', '"'])
        .nth(1)
        .filter(|value| value.starts_with("./") && !value.contains(".."))
    else {
        return vec![];
    };
    let base = parent.join(dependency.trim_start_matches("./"));
    let mut choices = vec![base.clone()];
    for extension in ["ts", "tsx", "js", "jsx", "json"] {
        choices.push(base.with_extension(extension));
        choices.push(base.join("index").with_extension(extension));
    }
    choices
}

pub(crate) fn rollback(
    store: &Store,
    workspace: &Workspace,
    run_id: &str,
    after: i64,
) -> Result<serde_json::Value> {
    let mut restored = BTreeSet::new();
    let mut conflicts = BTreeSet::new();
    for edit in store
        .applied_edits(run_id)?
        .into_iter()
        .rev()
        .filter(|edit| edit.id > after)
    {
        if conflicts.contains(&edit.path) {
            continue;
        }
        let outcome = (|| -> Result<()> {
            let current = read_optional(&workspace.root, &edit.path)?;
            ensure!(
                current.as_deref() == Some(&edit.after),
                "file changed outside the harness"
            );
            let full = resolve(&workspace.root, Path::new(&edit.path), false)?;
            store.change_edit_status(edit.id, "applied", "reverting")?;
            let change = (|| -> Result<()> {
                if let Some(before) = &edit.before {
                    let mut temp = tempfile::NamedTempFile::new_in(
                        full.parent().context("invalid rollback path")?,
                    )?;
                    temp.as_file()
                        .set_permissions(fs::metadata(&full)?.permissions())?;
                    temp.write_all(before.as_bytes())?;
                    temp.as_file().sync_all()?;
                    ensure!(
                        read_optional(&workspace.root, &edit.path)? == current,
                        "file changed during rollback"
                    );
                    temp.persist(&full)?;
                } else {
                    ensure!(
                        read_optional(&workspace.root, &edit.path)? == current,
                        "file changed during rollback"
                    );
                    fs::remove_file(&full)?;
                }
                Ok(())
            })();
            if let Err(error) = change {
                store.change_edit_status(edit.id, "reverting", "applied")?;
                return Err(error);
            }
            store.change_edit_status(edit.id, "reverting", "rolled_back")?;
            Ok(())
        })();
        if outcome.is_ok() {
            restored.insert(edit.path);
        } else {
            conflicts.insert(edit.path);
        }
    }
    Ok(serde_json::json!({"restored":restored,"conflicts":conflicts}))
}

#[derive(Default)]
pub(crate) struct Index {
    entries: BTreeMap<String, Indexed>,
}

struct Indexed {
    modified: Option<std::time::SystemTime>,
    size: u64,
    facts: Facts,
}

impl Index {
    pub(crate) fn refresh(&mut self, root: &Path, cancel: &CancellationToken) -> Result<()> {
        let mut present = BTreeSet::new();
        for full in files(root)
            .filter(|path| path.to_str().and_then(language_id).is_some())
            .take(3000)
        {
            ensure!(!cancel.is_cancelled(), "index refresh cancelled");
            let path = relative(root, &full)?;
            if resolve(root, Path::new(&path), false).is_err() {
                continue;
            }
            present.insert(path.clone());
            let metadata = fs::metadata(full)?;
            let (modified, size) = (metadata.modified().ok(), metadata.len());
            if self
                .entries
                .get(&path)
                .is_some_and(|entry| entry.modified == modified && entry.size == size)
            {
                continue;
            }
            if let Ok(text) = read(root, &path) {
                self.entries.insert(
                    path.clone(),
                    Indexed {
                        modified,
                        size,
                        facts: syntax(&path, &text),
                    },
                );
            }
        }
        self.entries.retain(|path, _| present.contains(path));
        Ok(())
    }

    pub(crate) fn inspect(
        &self,
        root: &Path,
        args: &crate::tools::Graph,
        mode: &str,
    ) -> Result<serde_json::Value> {
        let mut edges = BTreeMap::new();
        for (path, entry) in &self.entries {
            let targets = entry
                .facts
                .imports
                .iter()
                .filter_map(|import| {
                    related_sources(path, import).into_iter().find_map(|p| {
                        let p = p.to_str()?.replace('\\', "/");
                        (self.entries.contains_key(&p)
                            || resolve(root, Path::new(&p), false).is_ok_and(|p| p.is_file()))
                        .then_some(p)
                    })
                })
                .collect::<BTreeSet<_>>();
            edges.insert(path.clone(), targets);
        }
        let limit = args.limit.unwrap_or(36).clamp(1, 100);
        let path = args
            .path
            .as_deref()
            .map(|path| {
                resolve(root, Path::new(path), false).and_then(|full| relative(root, &full))
            })
            .transpose()?;
        if mode == "impact" {
            let path = path.context("impact analysis requires a starting path")?;
            let mut touched = BTreeSet::from([path.clone()]);
            let mut frontier = VecDeque::from([path.clone()]);
            while let Some(current) = frontier.pop_front() {
                for (source, deps) in &edges {
                    if touched.len() >= limit {
                        break;
                    }
                    if deps.contains(&current) && touched.insert(source.clone()) {
                        frontier.push_back(source.clone());
                    }
                }
            }
            let tests = self
                .entries
                .keys()
                .filter(|name| {
                    let name = name.to_lowercase();
                    let stem = Path::new(&path)
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or_default();
                    touched.contains(&name)
                        || (!stem.is_empty()
                            && name.contains(stem)
                            && (name.contains("test") || name.contains("spec")))
                })
                .take(limit)
                .collect::<Vec<_>>();
            return Ok(
                serde_json::json!({"path":path,"possible_dependents":touched,"possible_tests":tests}),
            );
        }
        let selected = if let Some(path) = path {
            let mut selected = BTreeSet::from([path.clone()]);
            let mut frontier = VecDeque::from([path]);
            while let Some(current) = frontier.pop_front() {
                if let Some(targets) = edges.get(&current) {
                    for target in targets {
                        if selected.len() >= limit {
                            break;
                        }
                        if selected.insert(target.clone()) {
                            frontier.push_back(target.clone());
                        }
                    }
                }
            }
            selected
        } else {
            self.entries.keys().take(limit).cloned().collect()
        };
        let rows = selected
            .iter()
            .map(|path| {
                let symbols = self
                    .entries
                    .get(path)
                    .map(|entry| entry.facts.symbols.iter().take(16).collect::<Vec<_>>());
                let deps = edges.get(path);
                if mode == "map" {
                    serde_json::json!({"path":path,"symbols":symbols,"dependencies":deps})
                } else {
                    serde_json::json!({"path":path,"dependencies":deps})
                }
            })
            .collect::<Vec<_>>();
        Ok(serde_json::json!({"indexed":self.entries.len(),"files":rows}))
    }
}
