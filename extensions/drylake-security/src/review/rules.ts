import type { Severity } from "../core/findings";

export type Language =
  | "js" | "py" | "go" | "java" | "php" | "rb" | "cs" | "rs"
  | "sh" | "docker" | "yaml" | "tf" | "json" | "html" | "sql" | "env" | "other";

export type ReviewRule = {
  id: string;
  title: string;
  severity: Severity;
  category: "Secrets" | "Injection" | "Crypto" | "Transport" | "Web" | "Deserialization" | "Config" | "Reliability" | "Supply chain" | "CI/CD";
  cwe?: string;
  languages: Language[] | "*";
  pattern: RegExp;
  /** Line must NOT match this for the rule to fire. */
  unless?: RegExp;
  /** Only report when the line also matches this. */
  when?: RegExp;
  message: string;
  fix: string;
  /** Capture group index holding a secret value to redact and entropy-check. */
  secretGroup?: number;
};

const ALL = "*" as const;
const SRC: Language[] = ["js", "py", "go", "java", "php", "rb", "cs", "rs", "sh", "yaml", "tf", "json", "html", "sql", "docker"];

export const LANGUAGE_BY_EXTENSION: Record<string, Language> = {
  ".js": "js", ".jsx": "js", ".mjs": "js", ".cjs": "js", ".ts": "js", ".tsx": "js", ".mts": "js", ".cts": "js", ".vue": "js", ".svelte": "js",
  ".py": "py", ".pyw": "py",
  ".go": "go",
  ".java": "java", ".kt": "java", ".kts": "java", ".scala": "java",
  ".php": "php",
  ".rb": "rb", ".erb": "rb",
  ".cs": "cs",
  ".rs": "rs",
  ".sh": "sh", ".bash": "sh", ".zsh": "sh", ".ps1": "sh",
  ".yml": "yaml", ".yaml": "yaml",
  ".tf": "tf", ".hcl": "tf",
  ".json": "json",
  ".html": "html", ".htm": "html",
  ".sql": "sql",
};

export function languageForPath(path: string): Language {
  const lower = path.toLowerCase();
  const base = lower.split(/[\\/]/).pop() ?? lower;
  if (base === "dockerfile" || base.endsWith(".dockerfile") || base.startsWith("dockerfile.")) return "docker";
  if (base === ".env" || base.startsWith(".env.")) return "env";
  const dot = base.lastIndexOf(".");
  if (dot < 0) return "other";
  return LANGUAGE_BY_EXTENSION[base.slice(dot)] ?? "other";
}

export const RULES: ReviewRule[] = [
  // ───────────── Secrets (any source file) ─────────────
  {
    id: "secret.aws-access-key", title: "AWS access key in source", severity: "critical", category: "Secrets", cwe: "CWE-798",
    languages: SRC, pattern: /\b((?:AKIA|ASIA)[0-9A-Z]{16})\b/, secretGroup: 1,
    message: "An AWS access key ID is committed in code. Anyone with repo access can use it.",
    fix: "Revoke the key in IAM, then load credentials from the environment or an AWS profile.",
  },
  {
    id: "secret.github-token", title: "GitHub token in source", severity: "critical", category: "Secrets", cwe: "CWE-798",
    languages: SRC, pattern: /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/, secretGroup: 1,
    message: "A GitHub token is committed in code.",
    fix: "Revoke it at github.com/settings/tokens and read it from an environment variable.",
  },
  {
    id: "secret.stripe-live", title: "Stripe live key in source", severity: "critical", category: "Secrets", cwe: "CWE-798",
    languages: SRC, pattern: /\b((?:sk|rk)_live_[A-Za-z0-9]{20,})\b/, secretGroup: 1,
    message: "A live Stripe secret key is committed in code. It can move money.",
    fix: "Roll the key in the Stripe dashboard and load it from the environment.",
  },
  {
    id: "secret.anthropic-key", title: "Anthropic API key in source", severity: "critical", category: "Secrets", cwe: "CWE-798",
    languages: SRC, pattern: /\b(sk-ant-[A-Za-z0-9_-]{30,})\b/, secretGroup: 1,
    message: "An Anthropic API key is committed in code.",
    fix: "Revoke it in the Claude Console and read ANTHROPIC_API_KEY from the environment.",
  },
  {
    id: "secret.openai-key", title: "OpenAI API key in source", severity: "critical", category: "Secrets", cwe: "CWE-798",
    languages: SRC, pattern: /\b(sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,})\b/, unless: /sk-ant-/, secretGroup: 1,
    message: "An OpenAI-style API key is committed in code.",
    fix: "Revoke the key and read it from the environment.",
  },
  {
    id: "secret.slack-token", title: "Slack token in source", severity: "high", category: "Secrets", cwe: "CWE-798",
    languages: SRC, pattern: /\b(xox[baprs]-[A-Za-z0-9-]{10,})\b/, secretGroup: 1,
    message: "A Slack token is committed in code.",
    fix: "Revoke it in the Slack app settings and load it from the environment.",
  },
  {
    id: "secret.google-api-key", title: "Google API key in source", severity: "high", category: "Secrets", cwe: "CWE-798",
    languages: SRC, pattern: /\b(AIza[0-9A-Za-z_-]{35})\b/, secretGroup: 1,
    message: "A Google API key is committed in code.",
    fix: "Restrict or rotate the key in Google Cloud and load it from configuration.",
  },
  {
    id: "secret.private-key", title: "Private key in source", severity: "critical", category: "Secrets", cwe: "CWE-321",
    languages: ALL, pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/,
    message: "A private key block is stored in the repository.",
    fix: "Remove it from the repo and its history, rotate the key, and load it from a secrets manager.",
  },
  {
    id: "secret.connection-string", title: "Database password in connection string", severity: "high", category: "Secrets", cwe: "CWE-798",
    languages: SRC, pattern: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqps?|mssql):\/\/[^:\s/"'@]+:([^@\s"']{3,})@/i, secretGroup: 1,
    unless: /:\/\/[^:]+:(\$\{|\{\{|<|password@|pass@|\*\*\*)/i,
    message: "A connection string with an inline password is committed in code.",
    fix: "Move the whole URL to an environment variable such as DATABASE_URL.",
  },
  {
    id: "secret.hardcoded-credential", title: "Hardcoded credential", severity: "high", category: "Secrets", cwe: "CWE-798",
    languages: ["js", "py", "go", "java", "php", "rb", "cs", "rs", "sh", "yaml", "tf"],
    pattern: /\b(?:api[_-]?key|apikey|secret(?:[_-]?key)?|client[_-]?secret|password|passwd|pwd|auth[_-]?token|access[_-]?token|private[_-]?key)\b["']?\s*(?::|=|:=|=>)\s*["'`]([^"'`\s]{8,})["'`]/i,
    secretGroup: 1,
    message: "A credential-looking value is assigned as a string literal.",
    fix: "Read it from the environment or a secrets manager instead of hardcoding it.",
  },

  // ───────────── JavaScript / TypeScript ─────────────
  {
    id: "js.eval", title: "eval() on dynamic input", severity: "high", category: "Injection", cwe: "CWE-95",
    languages: ["js"], pattern: /(?<![.\w])eval\s*\(\s*(?!["'`][^"'`$]*["'`]\s*\))/,
    message: "eval() runs any string as code. If any part comes from a user, file, or model output, it is code injection.",
    fix: "Use JSON.parse for data, or a lookup table / explicit function instead of evaluating strings.",
  },
  {
    id: "js.new-function", title: "new Function() builds code from strings", severity: "high", category: "Injection", cwe: "CWE-95",
    languages: ["js"], pattern: /\bnew\s+Function\s*\(/,
    message: "new Function() compiles strings into code, like eval().",
    fix: "Replace it with a normal function or a safe parser.",
  },
  {
    id: "js.command-injection", title: "Shell command built from variables", severity: "critical", category: "Injection", cwe: "CWE-78",
    // Bare exec()/execSync() (destructured import) or child_process/cp.exec(); never regex.exec() or db.exec().
    languages: ["js"], pattern: /(?:(?<![.\w$])|\b(?:child_process|childProcess|cp)\.)(?:exec|execSync)\s*\(\s*(?:`[^`]*\$\{|["'][^"']*["']\s*\+|[A-Za-z_$][\w$.]*\s*[,)])/,
    unless: /execFile/,
    message: "exec() passes the string to a shell. Interpolated values can inject extra commands.",
    fix: "Use execFile/spawn with an argument array and no shell, and validate inputs against an allowlist.",
  },
  {
    id: "js.spawn-shell", title: "Process spawned with shell: true", severity: "medium", category: "Injection", cwe: "CWE-78",
    languages: ["js"], pattern: /\bshell\s*:\s*true\b/,
    message: "shell: true sends arguments through a shell, so metacharacters in them are interpreted.",
    fix: "Drop shell: true and pass arguments as an array.",
  },
  {
    id: "js.sql-injection", title: "SQL query built with string interpolation", severity: "high", category: "Injection", cwe: "CWE-89",
    languages: ["js"],
    pattern: /\b(?:query|execute|raw|run|all|get|prepare|\$queryRawUnsafe|\$executeRawUnsafe|sequelize\.query)\s*\(\s*(?:`[^`]*\b(?:SELECT|INSERT|UPDATE|DELETE|WHERE|FROM)\b[^`]*\$\{|["'][^"']*\b(?:SELECT|INSERT|UPDATE|DELETE|WHERE)\b[^"']*["']\s*\+)/i,
    message: "User-controlled values concatenated into SQL can change the query.",
    fix: "Use parameterized queries (placeholders like $1 or ?) or the ORM's tagged template.",
  },
  {
    id: "js.prisma-raw-unsafe", title: "Prisma $queryRawUnsafe", severity: "medium", category: "Injection", cwe: "CWE-89",
    languages: ["js"], pattern: /\$(?:queryRawUnsafe|executeRawUnsafe)\s*\(\s*(?!["'][^"'$]*["']\s*[,)])/,
    message: "The Unsafe raw query APIs do not escape values.",
    fix: "Use $queryRaw with a tagged template so values are bound as parameters.",
  },
  {
    id: "js.innerhtml", title: "Assignment to innerHTML", severity: "medium", category: "Web", cwe: "CWE-79",
    languages: ["js", "html"], pattern: /\.(?:innerHTML|outerHTML)\s*\+?=\s*(?!["'`]\s*["'`]\s*;?)/,
    unless: /=\s*(?:escapeHtml|escape|sanitize|DOMPurify\.sanitize|he\.encode)\s*\(/,
    message: "Setting innerHTML with dynamic data allows cross-site scripting.",
    fix: "Use textContent, or sanitize with DOMPurify before inserting HTML.",
  },
  {
    id: "js.dangerously-set-inner-html", title: "dangerouslySetInnerHTML", severity: "medium", category: "Web", cwe: "CWE-79",
    languages: ["js"], pattern: /dangerouslySetInnerHTML\s*=\s*\{\s*\{\s*__html\s*:\s*(?!["'`])/,
    unless: /DOMPurify|sanitize/i,
    message: "Raw HTML rendered from a variable bypasses React's escaping.",
    fix: "Render text instead, or sanitize with DOMPurify.sanitize() first.",
  },
  {
    id: "js.document-write", title: "document.write with dynamic content", severity: "medium", category: "Web", cwe: "CWE-79",
    languages: ["js", "html"], pattern: /document\.write(?:ln)?\s*\(\s*(?!["'`][^"'`]*["'`]\s*\))/,
    message: "document.write() inserts raw HTML.",
    fix: "Build DOM nodes and use textContent.",
  },
  {
    id: "js.tls-disabled", title: "TLS certificate checks disabled", severity: "high", category: "Transport", cwe: "CWE-295",
    languages: ["js"], pattern: /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*[=:]\s*["']?0/,
    message: "Certificate validation is off, so any server can impersonate the real one.",
    fix: "Remove the override. If you need a private CA, pass it with the `ca` option.",
  },
  {
    id: "js.weak-hash", title: "MD5 or SHA-1 used", severity: "medium", category: "Crypto", cwe: "CWE-328",
    languages: ["js"], pattern: /createHash\s*\(\s*["'](?:md5|sha1)["']/i,
    message: "MD5 and SHA-1 are broken for security use (passwords, signatures, integrity).",
    fix: "Use SHA-256 for integrity, or bcrypt/scrypt/argon2 for passwords.",
  },
  {
    id: "js.insecure-random", title: "Math.random() used for a secret value", severity: "medium", category: "Crypto", cwe: "CWE-338",
    languages: ["js"], pattern: /Math\.random\s*\(\s*\)/, when: /token|secret|password|passwd|nonce|salt|otp|session|apikey|api_key|csrf/i,
    message: "Math.random() is predictable and must not generate secrets or tokens.",
    fix: "Use crypto.randomBytes() or crypto.randomUUID().",
  },
  {
    id: "js.cors-wildcard", title: "CORS allows any origin", severity: "medium", category: "Web", cwe: "CWE-942",
    languages: ["js"], pattern: /origin\s*:\s*["']\*["']|Access-Control-Allow-Origin["']?\s*,\s*["']\*["']|cors\(\s*\)/,
    message: "Any website can call this API from a visitor's browser.",
    fix: "Set an explicit allowlist of origins.",
  },
  {
    id: "js.jwt-none", title: "JWT accepts the 'none' algorithm", severity: "critical", category: "Crypto", cwe: "CWE-347",
    languages: ["js", "py"], pattern: /algorithms?\s*[:=]\s*\[?\s*["']none["']/i,
    message: "Tokens signed with 'none' have no signature, so anyone can forge them.",
    fix: "Pin the expected algorithm, e.g. algorithms: ['RS256'].",
  },
  {
    id: "js.jwt-decode-no-verify", title: "JWT decoded without verifying", severity: "medium", category: "Crypto", cwe: "CWE-347",
    languages: ["js"], pattern: /\bjwt\.decode\s*\(/,
    message: "jwt.decode() does not check the signature. Trusting its claims allows forged tokens.",
    fix: "Use jwt.verify() with the key and expected algorithm before trusting claims.",
  },
  {
    id: "js.path-traversal", title: "File path from request input", severity: "high", category: "Injection", cwe: "CWE-22",
    languages: ["js"], pattern: /\b(?:readFile|readFileSync|createReadStream|writeFile|writeFileSync|unlink|sendFile|download|path\.join|path\.resolve)\s*\([^)]*\breq\.(?:query|params|body|headers)/,
    message: "A request value builds a file path, so ../ can reach files outside the intended folder.",
    fix: "Resolve the path, then check it starts with the allowed base directory. Prefer IDs over paths.",
  },
  {
    id: "js.ssrf", title: "Outbound request to a user-supplied URL", severity: "high", category: "Injection", cwe: "CWE-918",
    languages: ["js"], pattern: /\b(?:fetch|axios(?:\.\w+)?|got|request|http\.get|https\.get|needle|superagent\.get)\s*\(\s*[^)]*\breq\.(?:query|params|body)/,
    message: "The server fetches a URL the caller controls (SSRF). It can reach internal services and cloud metadata.",
    fix: "Allowlist hosts, block private IP ranges, and do not forward the raw URL.",
  },
  {
    id: "js.open-redirect", title: "Redirect to a user-supplied URL", severity: "medium", category: "Web", cwe: "CWE-601",
    languages: ["js"], pattern: /\bres\.redirect\s*\(\s*(?:\d+\s*,\s*)?req\.(?:query|params|body)/,
    message: "Attackers can send users to a phishing site through your domain.",
    fix: "Only redirect to relative paths or an allowlist of hosts.",
  },
  {
    id: "js.regex-from-input", title: "RegExp built from request input", severity: "medium", category: "Injection", cwe: "CWE-1333",
    languages: ["js"], pattern: /new\s+RegExp\s*\(\s*req\.(?:query|params|body)/,
    message: "A crafted pattern can hang the server (ReDoS).",
    fix: "Escape the input, or match with plain string methods.",
  },
  {
    id: "js.log-secret", title: "Secret written to logs", severity: "medium", category: "Secrets", cwe: "CWE-532",
    languages: ["js"], pattern: /console\.(?:log|info|debug|warn|error)\s*\([^)]*\b(?:password|passwd|secret|token|apiKey|api_key|authorization|privateKey)\b/i,
    unless: /\b(?:password|secret|token)\s*(?:is|was|required|missing|invalid|expired|length)\b|["'`][^"'`]*\b(?:token|password|secret)\b[^"'`]*["'`]\s*\)/i,
    message: "Logs are copied to terminals, log services, and agent transcripts.",
    fix: "Log the field name only, or a masked value.",
  },
  {
    id: "js.insecure-cookie", title: "Cookie without Secure or HttpOnly", severity: "medium", category: "Web", cwe: "CWE-614",
    languages: ["js"], pattern: /\b(?:secure|httpOnly)\s*:\s*false\b/,
    when: /cookie|session/i,
    message: "Session cookies without Secure/HttpOnly can be stolen over HTTP or by injected scripts.",
    fix: "Set secure: true, httpOnly: true, and sameSite: 'lax' or 'strict'.",
  },
  {
    id: "js.empty-catch", title: "Error silently swallowed", severity: "low", category: "Reliability", cwe: "CWE-390",
    languages: ["js", "java", "cs"], pattern: /catch\s*(?:\([^)]*\))?\s*\{\s*\}/,
    message: "An empty catch hides failures, including failed security checks.",
    fix: "Log the error or rethrow it. If ignoring is intended, say why in a comment.",
  },

  // ───────────── Python ─────────────
  {
    id: "py.eval", title: "eval()/exec() on dynamic input", severity: "high", category: "Injection", cwe: "CWE-95",
    languages: ["py"], pattern: /(?<![.\w])(?:eval|exec)\s*\(\s*(?!["'][^"']*["']\s*\))/,
    message: "eval/exec run arbitrary Python code.",
    fix: "Use ast.literal_eval for literals, or json.loads for data.",
  },
  {
    id: "py.pickle", title: "Unpickling untrusted data", severity: "high", category: "Deserialization", cwe: "CWE-502",
    languages: ["py"], pattern: /\b(?:pickle|cPickle|dill|joblib)\.loads?\s*\(|\bmarshal\.loads?\s*\(/,
    message: "Loading a pickle runs code embedded in it.",
    fix: "Use JSON or another data-only format for anything that crosses a trust boundary.",
  },
  {
    id: "py.yaml-load", title: "yaml.load without SafeLoader", severity: "high", category: "Deserialization", cwe: "CWE-502",
    languages: ["py"], pattern: /\byaml\.(?:load|load_all)\s*\((?![^)]*Loader\s*=\s*(?:yaml\.)?C?SafeLoader)|\byaml\.unsafe_load\s*\(/,
    message: "yaml.load can construct arbitrary Python objects.",
    fix: "Use yaml.safe_load().",
  },
  {
    id: "py.shell-true", title: "subprocess with shell=True", severity: "high", category: "Injection", cwe: "CWE-78",
    languages: ["py"], pattern: /\bsubprocess\.\w+\s*\([^)]*shell\s*=\s*True/,
    message: "shell=True passes the command through a shell; interpolated values can inject commands.",
    fix: "Pass a list of arguments with shell=False (the default).",
  },
  {
    id: "py.os-system", title: "os.system / os.popen", severity: "high", category: "Injection", cwe: "CWE-78",
    languages: ["py"], pattern: /\bos\.(?:system|popen)\s*\(\s*(?!["'][^"'{%]*["']\s*\))/,
    message: "os.system runs a shell command string.",
    fix: "Use subprocess.run([...], check=True) with an argument list.",
  },
  {
    id: "py.sql-injection", title: "SQL built with f-string or % formatting", severity: "high", category: "Injection", cwe: "CWE-89",
    languages: ["py"], pattern: /\.(?:execute|executemany|raw|text)\s*\(\s*(?:f["'][^"']*\{|["'][^"']*["']\s*(?:%|\.format\s*\(|\+))/,
    when: /select|insert|update|delete|where|from/i,
    message: "Formatting values into SQL lets them change the query.",
    fix: "Pass values as parameters: cursor.execute(\"... WHERE id = %s\", (user_id,)).",
  },
  {
    id: "py.requests-verify-false", title: "TLS verification disabled", severity: "high", category: "Transport", cwe: "CWE-295",
    languages: ["py"], pattern: /\bverify\s*=\s*False\b|ssl\._create_unverified_context|CERT_NONE/,
    message: "Certificate checks are off, so traffic can be intercepted.",
    fix: "Remove verify=False. Point verify= at a CA bundle if you use a private CA.",
  },
  {
    id: "py.weak-hash", title: "MD5 or SHA-1 used", severity: "medium", category: "Crypto", cwe: "CWE-328",
    languages: ["py"], pattern: /\bhashlib\.(?:md5|sha1)\s*\((?![^)]*usedforsecurity\s*=\s*False)/,
    message: "MD5 and SHA-1 are not safe for security purposes.",
    fix: "Use hashlib.sha256, or passlib/argon2 for passwords.",
  },
  {
    id: "py.insecure-random", title: "random module used for a secret value", severity: "medium", category: "Crypto", cwe: "CWE-338",
    languages: ["py"], pattern: /\brandom\.(?:random|randint|choice|choices|getrandbits|randrange)\s*\(/, when: /token|secret|password|nonce|salt|otp|session|key/i,
    message: "The random module is predictable.",
    fix: "Use the secrets module (secrets.token_urlsafe, secrets.choice).",
  },
  {
    id: "py.flask-debug", title: "Debug mode enabled", severity: "high", category: "Config", cwe: "CWE-489",
    languages: ["py"], pattern: /\.run\s*\([^)]*debug\s*=\s*True|^\s*DEBUG\s*=\s*True\b/,
    message: "Debug mode exposes an interactive console or stack traces with secrets.",
    fix: "Drive debug from an environment variable and keep it off in production.",
  },
  {
    id: "py.jwt-no-verify", title: "JWT signature not verified", severity: "high", category: "Crypto", cwe: "CWE-347",
    languages: ["py"], pattern: /["']verify_signature["']\s*:\s*False|verify\s*=\s*False[^)]*jwt|jwt\.decode\([^)]*verify\s*=\s*False/,
    message: "Claims from an unverified token can be forged.",
    fix: "Decode with the key and algorithms=[...] and keep signature verification on.",
  },
  {
    id: "py.bare-except", title: "Bare except swallows everything", severity: "low", category: "Reliability", cwe: "CWE-396",
    languages: ["py"], pattern: /^\s*except\s*:\s*(?:pass)?\s*(?:#.*)?$/,
    message: "A bare except also catches KeyboardInterrupt and hides real failures.",
    fix: "Catch the specific exception and log it.",
  },
  {
    id: "py.mktemp", title: "tempfile.mktemp race", severity: "medium", category: "Reliability", cwe: "CWE-377",
    languages: ["py"], pattern: /\btempfile\.mktemp\s*\(/,
    message: "mktemp returns a name that another process can claim first.",
    fix: "Use tempfile.NamedTemporaryFile or mkstemp.",
  },

  // ───────────── Go ─────────────
  {
    id: "go.tls-skip-verify", title: "InsecureSkipVerify enabled", severity: "high", category: "Transport", cwe: "CWE-295",
    languages: ["go"], pattern: /InsecureSkipVerify\s*:\s*true/,
    message: "TLS certificate checks are disabled.",
    fix: "Remove it, or configure RootCAs for your private CA.",
  },
  {
    id: "go.sql-sprintf", title: "SQL built with fmt.Sprintf", severity: "high", category: "Injection", cwe: "CWE-89",
    languages: ["go"], pattern: /\.(?:Query|QueryRow|Exec|QueryContext|ExecContext)\s*\(\s*(?:ctx\s*,\s*)?fmt\.Sprintf/,
    message: "Formatted SQL lets values change the query.",
    fix: "Use placeholders ($1 or ?) and pass values as arguments.",
  },
  {
    id: "go.shell-exec", title: "exec.Command through a shell", severity: "high", category: "Injection", cwe: "CWE-78",
    languages: ["go"], pattern: /exec\.Command(?:Context)?\s*\([^)]*["'](?:sh|bash|cmd|cmd\.exe|powershell)["']\s*,\s*["'](?:-c|\/c|-Command)["']/,
    message: "Running through sh -c interprets metacharacters in arguments.",
    fix: "Call the binary directly with separate arguments.",
  },
  {
    id: "go.weak-hash", title: "MD5 or SHA-1 imported", severity: "medium", category: "Crypto", cwe: "CWE-328",
    languages: ["go"], pattern: /"crypto\/(?:md5|sha1)"/,
    message: "MD5/SHA-1 are not safe for security use.",
    fix: "Use crypto/sha256, or bcrypt for passwords.",
  },

  // ───────────── Java / Kotlin / C# ─────────────
  {
    id: "java.sql-concat", title: "SQL built with string concatenation", severity: "high", category: "Injection", cwe: "CWE-89",
    languages: ["java", "cs"], pattern: /\.(?:executeQuery|executeUpdate|execute|prepareStatement|createQuery|createNativeQuery|SqlCommand)\s*\(\s*"[^"]*"\s*\+/,
    message: "Concatenated SQL lets values change the query.",
    fix: "Use a PreparedStatement / parameterized command.",
  },
  {
    id: "java.runtime-exec", title: "Runtime.exec with dynamic input", severity: "high", category: "Injection", cwe: "CWE-78",
    languages: ["java"], pattern: /Runtime\.getRuntime\(\)\.exec\s*\(\s*(?!"[^"]*"\s*\))/,
    message: "A command string built from variables can inject commands.",
    fix: "Use ProcessBuilder with a fixed command and separate arguments.",
  },
  {
    id: "java.deserialization", title: "Java native deserialization", severity: "medium", category: "Deserialization", cwe: "CWE-502",
    languages: ["java"], pattern: /new\s+ObjectInputStream\s*\(|\.readObject\s*\(\s*\)/,
    message: "Deserializing untrusted bytes can execute gadget chains.",
    fix: "Use JSON, or an ObjectInputFilter allowlist.",
  },
  {
    id: "java.weak-hash", title: "MD5 or SHA-1 digest", severity: "medium", category: "Crypto", cwe: "CWE-328",
    languages: ["java"], pattern: /MessageDigest\.getInstance\s*\(\s*"(?:MD5|SHA-?1)"/i,
    message: "MD5/SHA-1 are not safe for security use.",
    fix: "Use SHA-256, or a password hash such as bcrypt.",
  },
  {
    id: "java.trust-all", title: "Hostname or certificate checks disabled", severity: "high", category: "Transport", cwe: "CWE-295",
    languages: ["java", "cs"], pattern: /ALLOW_ALL_HOSTNAME_VERIFIER|NoopHostnameVerifier|setHostnameVerifier\s*\(\s*\([^)]*\)\s*->\s*true|ServerCertificateValidationCallback\s*=.*=>\s*true/,
    message: "Any certificate is accepted.",
    fix: "Remove the override and use the platform trust store.",
  },

  // ───────────── PHP / Ruby ─────────────
  {
    id: "php.command-injection", title: "Shell call with request data", severity: "critical", category: "Injection", cwe: "CWE-78",
    languages: ["php"], pattern: /\b(?:system|exec|shell_exec|passthru|popen|proc_open)\s*\(\s*[^)]*\$_(?:GET|POST|REQUEST|COOKIE)/,
    message: "Request values reach a shell command.",
    fix: "Avoid the shell, or wrap each argument with escapeshellarg after allowlisting.",
  },
  {
    id: "php.sql-injection", title: "SQL with request data", severity: "critical", category: "Injection", cwe: "CWE-89",
    languages: ["php"], pattern: /(?:mysqli?_query|->query|->exec)\s*\([^)]*\$_(?:GET|POST|REQUEST|COOKIE)/,
    message: "Request values are concatenated into SQL.",
    fix: "Use PDO prepared statements with bound parameters.",
  },
  {
    id: "php.xss-echo", title: "Echo of raw request data", severity: "high", category: "Web", cwe: "CWE-79",
    languages: ["php"], pattern: /\b(?:echo|print)\s+[^;]*\$_(?:GET|POST|REQUEST|COOKIE)/, unless: /htmlspecialchars|htmlentities/,
    message: "Request values are printed into HTML without escaping.",
    fix: "Wrap output in htmlspecialchars($value, ENT_QUOTES).",
  },
  {
    id: "php.unserialize", title: "unserialize() on request data", severity: "critical", category: "Deserialization", cwe: "CWE-502",
    languages: ["php"], pattern: /\bunserialize\s*\([^)]*\$_(?:GET|POST|REQUEST|COOKIE)/,
    message: "unserialize on attacker data can trigger object injection.",
    fix: "Use json_decode.",
  },
  {
    id: "rb.sql-interpolation", title: "SQL string interpolation in ActiveRecord", severity: "high", category: "Injection", cwe: "CWE-89",
    languages: ["rb"], pattern: /\.(?:where|find_by_sql|order|select|joins|having|exists\?)\s*\(\s*["'][^"']*#\{/,
    message: "Interpolated values change the SQL.",
    fix: "Use placeholders: where('id = ?', id) or hash conditions.",
  },
  {
    id: "rb.command-injection", title: "Shell command with interpolation", severity: "high", category: "Injection", cwe: "CWE-78",
    languages: ["rb"], pattern: /`[^`]*#\{|\b(?:system|exec|spawn|%x)\s*\(?\s*["'][^"']*#\{/,
    message: "Interpolated values reach a shell.",
    fix: "Use system with separate arguments: system('cmd', arg).",
  },

  // ───────────── Shell / Docker / IaC / CI ─────────────
  {
    id: "sh.curl-pipe-shell", title: "Remote script piped into a shell", severity: "high", category: "Supply chain", cwe: "CWE-494",
    languages: ["sh", "docker", "yaml", "js", "json"], pattern: /\b(?:curl|wget|iwr|Invoke-WebRequest)\b[^|\n]*\|\s*(?:sudo\s+)?(?:ba|z)?sh\b|\|\s*iex\b/i,
    message: "Whatever the server returns runs immediately, with no integrity check.",
    fix: "Download to a file, verify a checksum or signature, then run it.",
  },
  {
    id: "sh.chmod-777", title: "World-writable permissions", severity: "medium", category: "Config", cwe: "CWE-732",
    languages: ["sh", "docker", "yaml"], pattern: /\bchmod\s+(?:-R\s+)?0?777\b/,
    message: "Every user on the machine can modify these files.",
    fix: "Grant only what is needed, e.g. 755 or 644.",
  },
  {
    id: "docker.latest", title: "Base image not pinned", severity: "low", category: "Supply chain", cwe: "CWE-1357",
    languages: ["docker"], pattern: /^\s*FROM\s+(?!scratch\b)(?:--platform=\S+\s+)?[^\s:@]+(?::latest)?(?:\s+AS\s+\w+)?\s*$/i,
    message: "The image can change under you between builds.",
    fix: "Pin a version tag, ideally with an @sha256 digest.",
  },
  {
    id: "docker.root", title: "Container runs as root", severity: "low", category: "Config", cwe: "CWE-250",
    languages: ["docker"], pattern: /^\s*USER\s+(?:root|0)\s*$/i,
    message: "A container escape starts with root privileges.",
    fix: "Create and switch to a non-root USER.",
  },
  {
    id: "k8s.privileged", title: "Privileged container", severity: "high", category: "Config", cwe: "CWE-250",
    languages: ["yaml"], pattern: /^\s*privileged\s*:\s*true\b|^\s*allowPrivilegeEscalation\s*:\s*true\b|^\s*hostPID\s*:\s*true\b|^\s*hostNetwork\s*:\s*true\b/,
    message: "The workload gets host-level access.",
    fix: "Remove privileged settings and set a restrictive securityContext.",
  },
  {
    id: "iac.open-ingress", title: "Ingress open to the internet", severity: "medium", category: "Config", cwe: "CWE-284",
    languages: ["tf", "yaml", "json"], pattern: /["']?0\.0\.0\.0\/0["']?|["']?::\/0["']?/,
    when: /cidr|ingress|source|from|ip_?range|allow/i,
    message: "The rule accepts traffic from every IP address.",
    fix: "Limit the CIDR to known ranges, or put the service behind a load balancer / VPN.",
  },
  {
    id: "gha.script-injection", title: "GitHub Actions script injection", severity: "high", category: "CI/CD", cwe: "CWE-78",
    languages: ["yaml"], pattern: /\$\{\{\s*github\.(?:event\.(?:issue|pull_request|comment|review|review_comment|discussion|head_commit|commits)\S*\.(?:title|body|message|name|label|ref|email)|head_ref)\s*\}\}/,
    message: "An attacker-controlled field (PR title, issue body, branch name) is expanded straight into a script.",
    fix: "Pass it through env: and reference \"$VAR\" in the script instead.",
  },
  {
    id: "gha.pull-request-target", title: "pull_request_target trigger", severity: "medium", category: "CI/CD", cwe: "CWE-829",
    languages: ["yaml"], pattern: /^\s*(?:-\s*)?pull_request_target\s*:?\s*$/,
    message: "Runs with repository secrets on code from forks. Checking out the PR head here is dangerous.",
    fix: "Use pull_request, or never check out untrusted code in this workflow.",
  },
  {
    id: "gha.unpinned-action", title: "Third-party action not pinned to a commit", severity: "low", category: "Supply chain", cwe: "CWE-829",
    languages: ["yaml"], pattern: /^\s*-?\s*uses\s*:\s*(?!actions\/|github\/|docker:\/\/|\.\/)[\w.-]+\/[\w./-]+@(?![0-9a-f]{40}\b)\S+/,
    message: "A tag can be moved to malicious code (as happened with tj-actions/changed-files).",
    fix: "Pin to the full commit SHA and note the version in a comment.",
  },

  // ───────────── Transport (any) ─────────────
  {
    id: "net.plain-http", title: "Plain HTTP endpoint", severity: "low", category: "Transport", cwe: "CWE-319",
    languages: ["js", "py", "go", "java", "php", "rb", "cs", "rs", "yaml", "tf"],
    pattern: /["'`]http:\/\/(?!localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|host\.docker\.internal|[\w.-]*\.local\b|[\w.-]*\.test\b|example\.(?:com|org)|www\.w3\.org|schemas\.|xmlns|json-schema\.org|purl\.org)[\w.-]+/i,
    message: "Traffic to this URL is unencrypted.",
    fix: "Use https://.",
  },
];
